"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const paper_1 = require("paper");
const project = new paper_1.Project([1000, 1000]);
const path = new paper_1.Path.Circle({
    center: [500, 500],
    radius: 100,
});
console.log(path.splitAt(100).toString());
console.log(path.splitAt(100).toString());
//# sourceMappingURL=test-split.js.map