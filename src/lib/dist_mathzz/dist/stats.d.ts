export declare class Stats {
    static mean(n: number[]): number;
    static stdev(n: number[], preReq?: {
        mean?: number;
    }): number;
    static rank(n: number, preReq?: {
        list?: number[];
        mean?: number;
        stdev?: number;
    }): number;
}
