import { sum } from "./index";

export class Stats {
  static mean(n: number[]): number {
    return sum(...n) / n.length;
  }

  static stdev(
    n: number[],
    preReq: {
      mean?: number;
    } = {}
  ): number {
    const mean = preReq.mean ?? this.mean(n);
    return Math.sqrt(
      n.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / n.length
    );
  }

  static rank(
    n: number,
    preReq: {
      list?: number[];
      mean?: number;
      stdev?: number;
    } = {}
  ): number {
    let mean: number;
    let stdev: number;

    if (preReq.mean === undefined) {
      if (preReq.list === undefined) {
        throw new Error("Either list or mean is required");
      }
      mean = this.mean(preReq.list);
    } else {
      mean = preReq.mean;
    }

    if (preReq.stdev === undefined) {
      if (preReq.list === undefined) {
        throw new Error("Either list or stdev is required");
      }
      stdev = this.stdev(preReq.list, { mean });
    } else {
      stdev = preReq.stdev;
    }

    return (n - mean) / stdev;
  }
}
