import { Path, Project } from "paper";
import * as fs from "fs";
import { PaperOffset } from "paperjs-offset";

const project = new Project([1000, 1000]);

const path = new Path.Circle({
  center: [500, 500],
  radius: 100,
});

console.log(path.splitAt(100).toString());
console.log(path.splitAt(100).toString());
