"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.roundSegmentSimpleCubic = void 0;
const paper_1 = __importDefault(require("paper"));
const path_utils_1 = require("../path-utils");
const mathzz_1 = require("mathzz");
const line_utils_1 = require("line-utils");
function roundSegmentSimpleCubic(segment, roundness) {
    if (roundness <= 0) {
        throw new Error("Roundness must be positive");
    }
    const prevSegment = segment.previous;
    const nextSegment = segment.next;
    if (!prevSegment || !nextSegment) {
        console.error("Can't round on first/last segment of opened path");
        return false;
    }
    const prevCurve = prevSegment.curve;
    const nextCurve = segment.curve;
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
    const prevNewSegment = path.divideAt(prevOffset);
    const nextNewSegment = path.divideAt(nextOffset);
    const prevHandleOut = new line_utils_1.Point(prevNewSegment.point)
        .vectorTo(segment.point)
        .lerpVector(2 / 3);
    const nextHandleIn = new line_utils_1.Point(nextNewSegment.point)
        .vectorTo(segment.point)
        .lerpVector(2 / 3);
    prevNewSegment.handleOut = new paper_1.default.Point(prevHandleOut.x, prevHandleOut.y);
    nextNewSegment.handleIn = new paper_1.default.Point(nextHandleIn.x, nextHandleIn.y);
    segment.remove();
    return true;
}
exports.roundSegmentSimpleCubic = roundSegmentSimpleCubic;
//# sourceMappingURL=simple-cubic.js.map