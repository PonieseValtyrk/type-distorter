"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Stats = void 0;
const index_1 = require("./index");
class Stats {
    static mean(n) {
        return (0, index_1.sum)(...n) / n.length;
    }
    static stdev(n, preReq = {}) {
        var _a;
        const mean = (_a = preReq.mean) !== null && _a !== void 0 ? _a : this.mean(n);
        return Math.sqrt(n.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / n.length);
    }
    static rank(n, preReq = {}) {
        let mean;
        let stdev;
        if (preReq.mean === undefined) {
            if (preReq.list === undefined) {
                throw new Error("Either list or mean is required");
            }
            mean = this.mean(preReq.list);
        }
        else {
            mean = preReq.mean;
        }
        if (preReq.stdev === undefined) {
            if (preReq.list === undefined) {
                throw new Error("Either list or stdev is required");
            }
            stdev = this.stdev(preReq.list, { mean });
        }
        else {
            stdev = preReq.stdev;
        }
        return (n - mean) / stdev;
    }
}
exports.Stats = Stats;
//# sourceMappingURL=stats.js.map