/**
 * PaperRoundCorners Bundled with Dependencies (mathzz, line-utils)
 * 
 * Sources:
 * - mathzz v0.0.6
 * - line-utils v0.0.4
 * - paperjs-round-corners v0.0.10
 */

/* ==============================================
   MODULE: mathzz
   ============================================== */
const MathZZ = (function () {
    const exports = {};

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    // Original mathzz implementation does not return null for div by zero
    function rlerp(a, b, n) {
        return (n - a) / (b - a);
    }

    function clamp(value, min, max) {
        return value < min ? min : value > max ? max : value;
    }

    const TMath = {
        eq: (a, b, tolerance = 1e-6) => Math.abs(a - b) <= tolerance
    };

    function positiveModulo(value, whole) {
        return ((value % whole) + whole) % whole;
    }

    exports.lerp = lerp;
    exports.rlerp = rlerp;
    exports.clamp = clamp;
    exports.positiveModulo = positiveModulo;
    exports.TMath = TMath;

    return exports;
})();


/* ==============================================
   MODULE: line-utils
   ============================================== */
const LineUtils = (function (MathZZ) {
    const exports = {};

    class Point {
        constructor(x, y) {
            if (typeof x === "object") {
                this.x = x.x;
                this.y = x.y;
            } else {
                this.x = x;
                this.y = y;
            }
        }
        lineBy(vector) {
            return new Line(this, new Point(this.x + vector.x, this.y + vector.y));
        }
        vectorTo(point) {
            return new Point(point.x - this.x, point.y - this.y);
        }
        lerpVector(t) {
            return new Point(this.x * t, this.y * t);
        }
    }

    class Line {
        constructor(p1, p2) {
            if (p2 === undefined) {
                this.p1 = new Point(p1.p1);
                this.p2 = new Point(p1.p2);
            } else {
                this.p1 = new Point(p1);
                this.p2 = new Point(p2);
            }
        }
        get generalForm() {
            const a = this.p1.y - this.p2.y;
            const b = this.p2.x - this.p1.x;
            const c = this.p1.x * this.p2.y - this.p2.x * this.p1.y;
            return [a, b, c];
        }
        intersectsAt(line) {
            if (!(line instanceof Line)) {
                line = new Line(line.p1, line.p2);
            }
            const [a1, b1, c1] = this.generalForm;
            const [a2, b2, c2] = line.generalForm;
            const det = a1 * b2 - a2 * b1;
            if (MathZZ.TMath.eq(det, 0)) {
                return null;
            }
            const x = (b1 * c2 - b2 * c1) / det;
            const y = (c1 * a2 - c2 * a1) / det;
            return new Point(x, y);
        }
    }

    exports.Point = Point;
    exports.Line = Line;
    return exports;
})(MathZZ);


/* ==============================================
   MODULE: paperjs-round-corners (Simulated / Inlined)
   ============================================== */

// Helpers from path-utils.ts
const PathUtils = (function (LineUtils) {
    const Point = LineUtils.Point;
    const Line = LineUtils.Line;

    function isAlmostSmooth(segment) {
        // Simple robust check using Paper.js segment properties
        // If it's a paper segment, use handles
        if (segment.handleIn && segment.handleOut) {
            const isZero = (v) => v.length < 0.1;
            // 1. Both handles zero -> Check linear segments
            if (isZero(segment.handleIn) && isZero(segment.handleOut)) {
                // It is a corner between two straight lines.
                // Check angle of the lines.
                var prev = segment.previous;
                var next = segment.next;
                if (!prev || !next) return false; // Endpoint

                var v1 = prev.point.subtract(segment.point);
                var v2 = next.point.subtract(segment.point);

                // If 180 deg apart, they are collinear
                var angleDiff = Math.abs(v1.angle - v2.angle);
                // Normalize to 0..360
                while (angleDiff < 0) angleDiff += 360;
                while (angleDiff > 360) angleDiff -= 360;

                // 180 deg means opposite directions (straight line through)
                // Tolerance 1 degree
                return Math.abs(angleDiff - 180) < 1;
            }

            // 2. One zero, one not -> Not smooth usually (transition from straight to curve)
            // Unless tangent matches line?
            // Let's assume if one is zero, it's not "smooth" in the G1 sense usually unless carefully aligned.
            // But checking angle is safer.
            var vIn = isZero(segment.handleIn) ?
                (segment.previous ? segment.previous.point.subtract(segment.point) : null) :
                segment.handleIn;

            var vOut = isZero(segment.handleOut) ?
                (segment.next ? segment.next.point.subtract(segment.point) : null) :
                segment.handleOut;

            if (!vIn || !vOut) return false;

            var angleDiff = Math.abs(vIn.angle - vOut.angle);
            while (angleDiff < 0) angleDiff += 360;
            while (angleDiff > 360) angleDiff -= 360;

            return Math.abs(angleDiff - 180) < 3;
        }
        return false;
    }
    return { isAlmostSmooth };
})(LineUtils);

// Method: Cubic
const MethodCubic = (function (MathZZ, LineUtils, PathUtils) {

    function rlerpLine(line, p) {
        const tx = MathZZ.rlerp(line.p1.x, line.p2.x, p.x);
        const ty = MathZZ.rlerp(line.p1.y, line.p2.y, p.y);

        if (tx === null || ty === null) return null; // Keep structure

        if (Number.isNaN(tx)) return ty;
        if (Number.isNaN(ty)) return tx;

        if (!MathZZ.TMath.eq(tx, ty, 1e-4)) return null;
        return tx;
    }

    function roundSegmentCubic(segment, roundness, options = {}) {
        if (roundness <= 0) throw new Error("Roundness must be positive");

        const prevSegment = segment.previous;
        const nextSegment = segment.next;

        if (!prevSegment || !nextSegment) {
            // console.error("Can't round on first/last segment of opened path");
            return false;
        }

        if (prevSegment && nextSegment && options.ignoreSmooth) {
            if (PathUtils.isAlmostSmooth(segment)) {
                if (window.bevelDebug && window.bevelDebugCount < 100) console.log("Rounding failed: Segment is almost smooth", segment.index);
                return false;
            }
        }

        const prevCurve = prevSegment.curve;
        const nextCurve = segment.curve;

        let effectiveRoundness = roundness;
        const minLen = Math.min(prevCurve.length, nextCurve.length);

        if (effectiveRoundness > minLen - 0.01) {
            // Safety Clamp: Ensure we don't exceed the segment length (with epsilon)
            // We relaxed the "half constraint" here to allow the preset to manage the budget (50/50 split).
            effectiveRoundness = minLen - 0.01;
            // if (window.bevelDebug && window.bevelDebugCount < 100) console.log("Rounding limited by geometry to", effectiveRoundness);
        }

        const path = segment.path;
        const offset = segment.location.offset;

        const prevOffset = MathZZ.positiveModulo(offset - effectiveRoundness, path.length);
        const nextOffset = MathZZ.positiveModulo(offset + effectiveRoundness, path.length);

        const prevLocation = path.getLocationAt(prevOffset);
        const nextLocation = path.getLocationAt(nextOffset);

        const tan1 = path.getTangentAt(prevOffset);
        const tan2 = path.getTangentAt(nextOffset);

        const tanLine1 = new LineUtils.Point(prevLocation.point).lineBy(tan1);
        const tanLine2 = new LineUtils.Point(nextLocation.point).lineBy(tan2.multiply(-1));

        // Check for Intersection Failure or Mismatch
        let iPoint = tanLine1.intersectsAt(tanLine2);

        var useFallback = false;
        if (!iPoint) {
            useFallback = true;
        } else {
            const rlerpLine1 = rlerpLine(tanLine1, iPoint);
            const rlerpLine2 = rlerpLine(tanLine2, iPoint);

            // Tolerance for floating point (epsilon)
            const tolerance = -0.01;

            // If they point backwards significantly, use fallback
            if (rlerpLine1 < tolerance || rlerpLine2 < tolerance) {
                if (window.bevelDebug && window.bevelDebugCount < 100) console.log("Rounding warning: Intersection backward", rlerpLine1, rlerpLine2, "Use Fallback");
                useFallback = true;
            }
        }

        if (useFallback) {
            // Fallback Strategy: Use linear chords to the corner vertex
            // This treats the corner as if it were formed by two straight lines from the cut points.
            // Guarantees intersection at the original corner point.

            // Recalculate 'tanLine' based on chord: CutPoint -> CornerPoint
            const cornerPt = segment.point;

            // Vectors pointing TO the corner
            const v1 = new LineUtils.Point(cornerPt.x - prevLocation.point.x, cornerPt.y - prevLocation.point.y);
            const v2 = new LineUtils.Point(cornerPt.x - nextLocation.point.x, cornerPt.y - nextLocation.point.y);

            // We need tangents for the bezier generation.
            // If we use these chords as tangents, iPoint is exactly cornerPt.
            iPoint = new LineUtils.Point(cornerPt.x, cornerPt.y);

            // Update Lines for handle calculation?
            // Actually we just need iPoint and the CutPoints for handle placement.
            // tanLine1 and tanLine2 are only used for finding iPoint.
            // We proceed with iPoint = cornerPt.
        }

        // We need to use paper object passed globally or attached to segment
        let PaperScope = window.paper;
        if (segment.path && segment.path.project && segment.path.project.paper) {
            PaperScope = segment.path.project.paper;
        }

        if (!PaperScope || !PaperScope.Point) {
            console.error("PaperScope not found or Point constructor missing");
            return false;
        }

        // Execute Split
        // Note: PaperJS divideAt might fail if point is too close to existing segment.
        const prevNewSegment = path.divideAt(prevOffset);
        const nextNewSegment = path.divideAt(nextOffset);

        if (!prevNewSegment || !nextNewSegment) return false;

        // Calculate handles using 2/3 rule approximation for circular arc
        const prevHandleOut = new LineUtils.Point(prevNewSegment.point)
            .vectorTo(iPoint)
            .lerpVector(2 / 3);

        const nextHandleIn = new LineUtils.Point(nextNewSegment.point)
            .vectorTo(iPoint)
            .lerpVector(2 / 3);

        prevNewSegment.handleOut = new PaperScope.Point(prevHandleOut.x, prevHandleOut.y);
        nextNewSegment.handleIn = new PaperScope.Point(nextHandleIn.x, nextHandleIn.y);

        // Remove the original corner segment
        segment.remove();

        return true;
    }

    return { roundSegmentCubic };
})(MathZZ, LineUtils, PathUtils);


// Main Class
export class PaperRoundCorners {
    static round(segment, roundness, options = { method: "cubic" }) {
        if (options.method === "cubic") {
            try {
                // Pass options down to method
                return MethodCubic.roundSegmentCubic(segment, roundness, options);
            } catch (e) {
                if (window.bevelDebug && window.bevelDebugCount < 100) console.warn("Rounding exception", e);
                return false;
            }
        }
        return false;
    }

    static roundMany(segments, roundness, options = { method: "cubic" }) {
        return [...segments].map((segment) => this.round(segment, roundness, options));
    }

    static roundMap(segments, options = { method: "cubic" }) {
        return new Map();
    }
}
