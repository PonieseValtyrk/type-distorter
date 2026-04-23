"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
const paper_1 = require("paper");
const fs = __importStar(require("fs"));
const paperjs_offset_1 = require("paperjs-offset");
const project = new paper_1.Project([1000, 1000]);
// const path = new Path({
//   pathData: "M-30,0v120c-50.64583,44.93326 -71.88194,114.43326 -55,180",
//   strokeColor: "#000",
// });
const path = new paper_1.Path({
    pathData: "M 0 0 c 0 300 200 100 -100 100 c 0 300 200 100 -100 100",
    strokeColor: "#000",
});
const segment = path.segments[1];
const ROUNDNESS = 50;
const curve1 = segment.previous.curve;
const curve2 = segment.curve;
const pathA = new paper_1.Path({
    segments: [curve1.segment1.clone(), curve1.segment2.clone()],
    insert: false,
});
const pathB = new paper_1.Path({
    segments: [curve2.segment1.clone(), curve2.segment2.clone()],
    insert: false,
});
const pathAIn = paperjs_offset_1.PaperOffset.offset(pathA, -ROUNDNESS);
const pathBIn = paperjs_offset_1.PaperOffset.offset(pathB, -ROUNDNESS);
const pathAOut = paperjs_offset_1.PaperOffset.offset(pathA, ROUNDNESS);
const pathBOut = paperjs_offset_1.PaperOffset.offset(pathB, ROUNDNESS);
pathAIn.set({ strokeColor: "#f00" }).addTo(project.activeLayer);
pathBIn.set({ strokeColor: "#f00" }).addTo(project.activeLayer);
pathAOut.set({ strokeColor: "#0c0" }).addTo(project.activeLayer);
pathBOut.set({ strokeColor: "#0c0" }).addTo(project.activeLayer);
const intersections = [
    ...pathAIn.getIntersections(pathBIn),
    ...pathAOut.getIntersections(pathBOut),
];
if (intersections.length !== 1) {
    throw new Error(`Expected exactly 1 intersection, got ${intersections.length}`);
}
const center = intersections[0].point;
const circle = new paper_1.Path.Circle({
    center,
    radius: ROUNDNESS,
    strokeColor: "#00f",
});
const locA = pathA.getNearestLocation(center);
new paper_1.Path.Circle({
    center: locA.point,
    radius: 3,
    fillColor: "#c0c",
});
const locB = pathB.getNearestLocation(center);
new paper_1.Path.Circle({
    center: locB.point,
    radius: 3,
    fillColor: "#c0c",
});
const centerLine = new paper_1.Path.Line({
    from: center,
    to: segment.point,
    strokeColor: "#0cf",
});
const crossings = centerLine.getCrossings(circle);
if (crossings.length !== 1) {
    throw new Error(`Expected exactly 1 crossing, got ${crossings.length}`);
}
const midPoint = crossings[0].point;
new paper_1.Path.Circle({
    center: midPoint,
    radius: 3,
    fillColor: "#c0c",
});
const arc = new paper_1.Path({
    strokeColor: "#999",
    insert: false,
});
arc.moveTo(locA.point);
arc.arcTo(midPoint, locB.point);
console.log(arc.segments.length);
const segmentA = path.divideAt(path.getNearestLocation(locA.point));
const segmentB = path.divideAt(path.getNearestLocation(locB.point));
segmentA.handleOut = arc.firstSegment.handleOut;
segmentB.handleIn = arc.lastSegment.handleIn;
if (arc.length > 2) {
    segment.point = arc.segments[1].point;
    segment.handleIn = arc.segments[1].handleIn;
    segment.handleOut = arc.segments[1].handleOut;
}
else {
    segment.remove();
}
const svg = project.exportSVG({ asString: true, bounds: "content" });
fs.writeFileSync("test002.svg", svg);
//# sourceMappingURL=test002.js.map