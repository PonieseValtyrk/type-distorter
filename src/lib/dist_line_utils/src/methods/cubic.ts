import paper from "paper";
import { isAlmostSmooth } from "../path-utils";
import { positiveModulo, rlerp, TMath } from "mathzz";
import { LineDef, Point } from "line-utils";
import { PointDef } from "line-utils/src/Point";

function rlerpLine(line: LineDef, p: PointDef): number | null {
  const tx = rlerp(line.p1.x, line.p2.x, p.x);
  const ty = rlerp(line.p1.y, line.p2.y, p.y);
  if (tx === null || ty === null) {
    return null;
  }

  if (Number.isNaN(tx)) {
    return ty;
  }

  if (Number.isNaN(ty)) {
    return tx;
  }

  if (!TMath.eq(tx, ty, 1e-6)) {
    return null;
  }

  return tx;
}

export function roundSegmentCubic(
  segment: paper.Segment,
  roundness: number
): boolean {
  if (roundness <= 0) {
    throw new Error("Roundness must be positive");
  }

  const prevSegment = segment.previous;
  const nextSegment = segment.next;

  // console.log("Prev segment offset: %f", prevSegment.location.offset);
  // console.log("Curr segment offset: %f", segment.location.offset);
  // console.log("Next segment offset: %f", nextSegment.location.offset);

  if (!prevSegment || !nextSegment) {
    console.error("Can't round on first/last segment of opened path");
    return false;
  }

  const prevCurve = prevSegment.curve;
  const nextCurve = segment.curve;

  // console.log("Prev curve length: %f", prevCurve.length);
  // console.log("Next curve length: %f", nextCurve.length);

  if (isAlmostSmooth(segment)) {
    console.warn("Can't round an already smooth segment");
    return false;
  }

  if (roundness >= prevCurve.length || roundness >= nextCurve.length) {
    console.error(
      "Roundness value can't exceed curve length before/after the segment"
    );
    return false;
  }

  const path: paper.Path = segment.path;
  const offset = segment.location.offset;

  const prevOffset = positiveModulo(offset - roundness, path.length);
  const nextOffset = positiveModulo(offset + roundness, path.length);

  const prevLocation = path.getLocationAt(prevOffset);
  const nextLocation = path.getLocationAt(nextOffset);

  const tan1: paper.Point = path.getTangentAt(prevOffset);
  const tan2: paper.Point = path.getTangentAt(nextOffset);

  const tanLine1 = new Point(prevLocation.point).lineBy(tan1);
  const tanLine2 = new Point(nextLocation.point).lineBy(tan2.multiply(-1));

  const iPoint = tanLine1.intersectsAt(tanLine2);

  if (!iPoint) {
    console.error("Can't round a segment with no intersection point");
    return false;
  }

  const rlerpLine1 = rlerpLine(tanLine1, iPoint);
  const rlerpLine2 = rlerpLine(tanLine2, iPoint);

  if (Math.sign(rlerpLine1) !== Math.sign(rlerpLine2)) {
    console.error(
      "Can't round a segment with no intersection point in the same direction of tangents"
    );
    return false;
  }

  const prevNewSegment: paper.Segment = path.divideAt(prevOffset);
  const nextNewSegment: paper.Segment = path.divideAt(nextOffset);

  const prevHandleOut = new Point(prevNewSegment.point)
    .vectorTo(iPoint)
    .lerpVector(2 / 3);
  const nextHandleIn = new Point(nextNewSegment.point)
    .vectorTo(iPoint)
    .lerpVector(2 / 3);

  prevNewSegment.handleOut = new paper.Point(prevHandleOut.x, prevHandleOut.y);
  nextNewSegment.handleIn = new paper.Point(nextHandleIn.x, nextHandleIn.y);

  segment.remove();

  return true;
}
