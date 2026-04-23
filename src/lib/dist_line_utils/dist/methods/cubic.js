"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.roundSegmentCubic = void 0;
const paper_1 = __importDefault(require("paper"));
const path_utils_1 = require("../path-utils");
const mathzz_1 = require("mathzz");
const line_utils_1 = require("line-utils");
function rlerpLine(line, p) {
    const tx = (0, mathzz_1.rlerp)(line.p1.x, line.p2.x, p.x);
    const ty = (0, mathzz_1.rlerp)(line.p1.y, line.p2.y, p.y);
    if (tx === null || ty === null) {
        return null;
    }
    if (Number.isNaN(tx)) {
        return ty;
    }
    if (Number.isNaN(ty)) {
        return tx;
    }
    if (!mathzz_1.TMath.eq(tx, ty, 1e-6)) {
        return null;
    }
    return tx;
}
function roundSegmentCubic(segment, roundness) {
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
    if ((0, path_utils_1.isAlmostSmooth)(segment)) {
        console.warn("Can't round an already smooth segment");
        return false;
    }
    if (roundness >= prevCurve.length || roundness >= nextCurve.length) {
        console.error("Roundness value can't exceed curve length before/after the segment");
        return false;
    }
    const path = segment.path;
    const offset = segment.location.offset;
    const prevOffset = (0, mathzz_1.positiveModulo)(offset - roundness, path.length);
    const nextOffset = (0, mathzz_1.positiveModulo)(offset + roundness, path.length);
    const prevLocation = path.getLocationAt(prevOffset);
    const nextLocation = path.getLocationAt(nextOffset);
    const tan1 = path.getTangentAt(prevOffset);
    const tan2 = path.getTangentAt(nextOffset);
    const tanLine1 = new line_utils_1.Point(prevLocation.point).lineBy(tan1);
    const tanLine2 = new line_utils_1.Point(nextLocation.point).lineBy(tan2.multiply(-1));
    const iPoint = tanLine1.intersectsAt(tanLine2);
    if (!iPoint) {
        console.error("Can't round a segment with no intersection point");
        return false;
    }
    const rlerpLine1 = rlerpLine(tanLine1, iPoint);
    const rlerpLine2 = rlerpLine(tanLine2, iPoint);
    if (Math.sign(rlerpLine1) !== Math.sign(rlerpLine2)) {
        console.error("Can't round a segment with no intersection point in the same direction of tangents");
        return false;
    }
    const prevNewSegment = path.divideAt(prevOffset);
    const nextNewSegment = path.divideAt(nextOffset);
    const prevHandleOut = new line_utils_1.Point(prevNewSegment.point)
        .vectorTo(iPoint)
        .lerpVector(2 / 3);
    const nextHandleIn = new line_utils_1.Point(nextNewSegment.point)
        .vectorTo(iPoint)
        .lerpVector(2 / 3);
    prevNewSegment.handleOut = new paper_1.default.Point(prevHandleOut.x, prevHandleOut.y);
    nextNewSegment.handleIn = new paper_1.default.Point(nextHandleIn.x, nextHandleIn.y);
    segment.remove();
    return true;
}
exports.roundSegmentCubic = roundSegmentCubic;
//# sourceMappingURL=cubic.js.map