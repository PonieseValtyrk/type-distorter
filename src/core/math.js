// src/core/math.js

export function applyLens(point, lens, effectiveCenter, normal, item) {
  if (!lens.transformFunction) return point;

  // Use lens.effective values if available (from animation), otherwise direct values
  const eff = lens.effective || lens;

  const r_raw = eff.radius !== undefined ? eff.radius : lens.radius;

  // Adaptive Radius for Rectangular Lenses
  let r = r_raw;
  if (lens.shape === 'rect') {
    const dx = point.x - effectiveCenter.x;
    const dy = point.y - effectiveCenter.y;
    if (dx !== 0 || dy !== 0) {
      // Calculate distance to edge of box (width/2, height/2)
      const halfW = (eff.width !== undefined ? eff.width : (params.radius !== undefined ? params.radius * 2 : (lens.width || 400))) / 2;
      const halfH = (eff.height !== undefined ? eff.height : (params.radius !== undefined ? params.radius * 2 : (lens.height || 400))) / 2;

      // Ray intersection logic
      // t_x = halfW / abs(dx)
      // t_y = halfH / abs(dy)
      // t = min(t_x, t_y)
      // Boundary point = effectiveCenter + vector * t
      // effectiveRadius = length(vector * t) = length(vector) * t = dist * t

      let tX = Number.MAX_VALUE;
      let tY = Number.MAX_VALUE;

      if (dx !== 0) tX = halfW / Math.abs(dx);
      if (dy !== 0) tY = halfH / Math.abs(dy);

      const scale = Math.min(tX, tY);

      // Current distance
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Adaptive radius is the distance from center to the box edge along this angle
      r = dist * scale;
    } else {
      // At center, radius matters less, but let's default to min dimension?
      // Or just leave as is. Code usually handles dist=0 safely.
      r = Math.min((eff.width || lens.width) / 2, (eff.height || lens.height) / 2);
    }
  }

  const s = eff.strength !== undefined ? eff.strength : 1;
  const c1 = eff.custom1 !== undefined ? eff.custom1 : (lens.params.custom1 || 0);
  const c2 = eff.custom2 !== undefined ? eff.custom2 : (lens.params.custom2 || 0);

  // Ensure lensData has params for the user script
  if (!eff.params) eff.params = lens.params || {};

  try {
    const result = lens.transformFunction(
      point,
      effectiveCenter,
      r,
      s,
      paper, // Assumes global paper object
      c1,
      c2,
      normal || new paper.Point(0, 0),
      item,
      eff // lensData
    );

    // Safeguard: Point-level transformation MUST return a Point.
    // If it returned an Item (likely a hybrid preset logic error), return the original point.
    if (result && result instanceof paper.Point) {
      return result;
    } else if (result && result instanceof paper.Item) {
      // This shouldn't happen if Object-level check is working, 
      // but for robustness in geometric mode, we fail gracefully.
      return point;
    }
    return result || point;
  } catch (e) {
    // Fail silently or warn once to avoid flooding console
    return point;
  }
}

export function transformPoint(point, lensContext, normal) {
  // If normal is explicitly passed, wrap it in a transient object or pass differently?
  // applyLens takes (point, lens, effectiveCenter).
  // We can attach normal to effectiveCenter temporarily or change applyLens signature?
  // Let's modify applyLens to take normal as 4th arg? No, applyLens logic is above.
  // The cleanest way without changing applyLens signature too much for other callers
  // is to change how we call it.
  // But wait, applyLens signature is: applyLens(point, lens, effectiveCenter)

  // Actually, let's explicitly add normal argument to applyLens on line 3 too?
  // Yes, let's allow applyLens(point, lens, effectiveCenter, normal, item)
  const item = lensContext.item;
  return applyLens(point, lensContext.lens, lensContext.effectiveCenter, normal, item);
}

function transformVector(anchor, vector, transformedAnchor, lensContext, normal) {
  if (vector.isZero()) return new paper.Point(0, 0);
  const epsilon = 0.5;
  const dir = vector.normalize();
  const pProbe = anchor.add(dir.multiply(epsilon));
  // For the probe, we can use the same normal as the anchor
  const tProbe = transformPoint(pProbe, lensContext, normal);
  const tVectorDir = tProbe.subtract(transformedAnchor);
  const localScale = tVectorDir.length / epsilon;
  return tVectorDir.normalize(vector.length * localScale);
}

function fitSingleCurve(curve, rootPath, lensContext) {
  const p1 = rootPath.localToGlobal(curve.segment1.point);
  const p2 = rootPath.localToGlobal(curve.segment2.point);
  const h1_end = rootPath.localToGlobal(
    curve.segment1.point.add(curve.segment1.handleOut)
  );
  const h2_end = rootPath.localToGlobal(
    curve.segment2.point.add(curve.segment2.handleIn)
  );
  let h1 = h1_end.subtract(p1);
  let h2 = h2_end.subtract(p2);
  if (h1.isZero() && h2.isZero()) {
    const vec = p2.subtract(p1);
    h1 = vec.multiply(0.33);
    h2 = vec.multiply(-0.33);
  } else if (h1.isZero()) h1 = p2.subtract(p1).multiply(0.33);
  else if (h2.isZero()) h2 = p1.subtract(p2).multiply(0.33);

  // Calculate normals at start and end
  const n1 = curve.getNormalAtTime(0);
  const n2 = curve.getNormalAtTime(1);

  const tp1 = transformPoint(p1, lensContext, n1);
  const tp2 = transformPoint(p2, lensContext, n2);
  const th1 = transformVector(p1, h1, tp1, lensContext, n1);
  const th2 = transformVector(p2, h2, tp2, lensContext, n2);

  return {
    startPoint: tp1,
    endPoint: tp2,
    handleOut: th1,
    handleIn: th2,
  };
}

function processCurveRecursively(
  curve,
  depth,
  rootPath,
  maxDepth,
  errorThreshold,
  lensContext
) {
  const fit = fitSingleCurve(curve, rootPath, lensContext);

  // Use lens-specific isAdaptive setting
  if (!lensContext.lens.isAdaptive || depth >= maxDepth) return [fit];

  const midGlobal = rootPath.localToGlobal(curve.getPointAtTime(0.5));
  const midNormal = curve.getNormalAtTime(0.5);
  const midTarget = transformPoint(midGlobal, lensContext, midNormal);
  const P0 = fit.startPoint;
  const P3 = fit.endPoint;
  const P1 = P0.add(fit.handleOut);
  const P2 = P3.add(fit.handleIn);
  const midActual = P0.multiply(0.125)
    .add(P1.multiply(0.375))
    .add(P2.multiply(0.375))
    .add(P3.multiply(0.125));

  if (midTarget.getDistance(midActual) > errorThreshold) {
    const left = curve.getPart(0, 0.5);
    const right = curve.getPart(0.5, 1);
    return processCurveRecursively(
      left,
      depth + 1,
      rootPath,
      maxDepth,
      errorThreshold,
      lensContext
    ).concat(
      processCurveRecursively(
        right,
        depth + 1,
        rootPath,
        maxDepth,
        errorThreshold,
        lensContext
      )
    );
  }
  return [fit];
}

export function transformPathGeometry(originalPath, lensContext, config) {
  // Config usually contains { maxDepth, errorThreshold }
  // In the old code this came from params.staticMaxDepth etc.
  const maxDepth = config.maxDepth || 5;
  const errorThreshold = config.errorThreshold || 2;

  const newPath = new paper.Path();
  newPath.closed = originalPath.closed;
  const finalSegmentsData = [];
  const curves = originalPath.curves;

  for (let i = 0; i < curves.length; i++) {
    const fits = processCurveRecursively(
      curves[i],
      0,
      originalPath,
      maxDepth,
      errorThreshold,
      lensContext
    );
    for (let k = 0; k < fits.length; k++) {
      const f = fits[k];
      if (finalSegmentsData.length === 0)
        finalSegmentsData.push({
          point: f.startPoint,
          handleIn: new paper.Point(0, 0),
          handleOut: f.handleOut,
        });
      else
        finalSegmentsData[finalSegmentsData.length - 1].handleOut =
          f.handleOut;
      finalSegmentsData.push({
        point: f.endPoint,
        handleIn: f.handleIn,
        handleOut: new paper.Point(0, 0),
      });
    }
  }
  if (newPath.closed && finalSegmentsData.length > 0) {
    finalSegmentsData[0].handleIn =
      finalSegmentsData[finalSegmentsData.length - 1].handleIn;
    finalSegmentsData.pop();
  }
  finalSegmentsData.forEach((d) =>
    newPath.add(new paper.Segment(d.point, d.handleIn, d.handleOut))
  );
  return newPath;
}
