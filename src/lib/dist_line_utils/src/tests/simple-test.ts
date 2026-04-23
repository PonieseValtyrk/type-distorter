import { Path, Project, Size } from "paper";
import { roundSegmentCubic } from "../methods/cubic";
import { PaperRoundCorners } from "../index";
import * as fs from "fs";

const project = new Project(new Size(1000, 1000));

const path = new Path({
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

PaperRoundCorners.roundMany([path.segments[1], path.segments[2]], 50);

console.log(path.pathData);
