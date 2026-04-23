"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DegTrig = void 0;
class DegTrig {
    static toDegrees(rad) {
        return (rad * 180) / Math.PI;
    }
    static toRadians(deg) {
        return (deg * Math.PI) / 180;
    }
    static sin(deg) {
        return Math.sin(this.toRadians(deg));
    }
    static cos(deg) {
        return Math.cos(this.toRadians(deg));
    }
    static tan(deg) {
        return Math.tan(this.toRadians(deg));
    }
    static asin(x) {
        return this.toDegrees(Math.asin(x));
    }
    static acos(x) {
        return this.toDegrees(Math.acos(x));
    }
    static atan(x) {
        return this.toDegrees(Math.atan(x));
    }
    static atan2(y, x) {
        return this.toDegrees(Math.atan2(y, x));
    }
}
exports.DegTrig = DegTrig;
//# sourceMappingURL=degTrig.js.map