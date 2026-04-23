"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isAlmostSmooth = void 0;
const line_utils_1 = require("line-utils");
function isAlmostSmooth(segment) {
    const prev = segment.previous;
    const next = segment.next;
    if (!prev || !next) {
        throw new Error("Can't check smoothness of first/last segment of opened path");
    }
    const prevCurve = segment.previous.curve;
    const nextCurve = segment.curve;
    const prevP1 = new line_utils_1.Point(prevCurve.point1);
    const prevP2 = new line_utils_1.Point(prevCurve.point2);
    const nextP1 = new line_utils_1.Point(nextCurve.point1);
    const nextP2 = new line_utils_1.Point(nextCurve.point2);
    const prevH1 = prevP1.vectorTo(prevCurve.handle1);
    const prevH2 = prevP2.vectorTo(prevCurve.handle2);
    const nextH1 = nextP1.vectorTo(nextCurve.handle1);
    const nextH2 = nextP2.vectorTo(nextCurve.handle2);
    const line1 = prevCurve.isStraight()
        ? new line_utils_1.Line(prevP1, prevP2)
        : prevCurve.handle2.isZero()
            ? new line_utils_1.Line(prevP2, prevH1)
            : new line_utils_1.Line(prevP2, prevH2);
    const line2 = nextCurve.isStraight()
        ? new line_utils_1.Line(nextP1, nextP2)
        : nextCurve.handle1.isZero()
            ? new line_utils_1.Line(nextP1, nextH2)
            : new line_utils_1.Line(nextP1, nextH1);
    return line1.isExtensionOf(line2);
}
exports.isAlmostSmooth = isAlmostSmooth;
//# sourceMappingURL=path-utils.js.map