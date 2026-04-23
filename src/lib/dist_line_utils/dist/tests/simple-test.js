"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const paper_1 = require("paper");
const index_1 = require("../index");
const project = new paper_1.Project(new paper_1.Size(1000, 1000));
const path = new paper_1.Path({
    segments: [
        [100, 0],
        [100, 100],
        [0, 200],
        [0, 300],
    ],
    strokeWidth: 1,
    strokeColor: "black",
    fillColor: null,
});
index_1.PaperRoundCorners.roundMany([path.segments[1], path.segments[2]], 50);
console.log(path.pathData);
//# sourceMappingURL=simple-test.js.map