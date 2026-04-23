import paper, { Path } from "paper";
import { isAlmostSmooth } from "../path-utils";
import { positiveModulo, rlerp, TMath } from "mathzz";
import { LineDef, Point } from "line-utils";
import { PointDef } from "line-utils/src/Point";
import { PaperOffset } from "paperjs-offset";
export function roundSegmentArc(
  segment: paper.Segment,
  radius: number
): boolean {
  if (radius <= 0) {
    throw new Error("Radius must be positive");
  }

  const path = segment.path;

  const prevSegment = segment.previous;
  const nextSegment = segment.next;

  if (!prevSegment || !nextSegment) {
    console.error("Can't round on first/last segment of opened path");
    return;
  }

  const prevCurve = prevSegment.curve;
  const nextCurve = segment.curve;

  const pathA = new Path({
    segments: [prevCurve.segment1.clone(), prevCurve.segment2.clone()],
    insert: false,
  });

  const pathB = new Path({
    segments: [nextCurve.segment1.clone(), nextCurve.segment2.clone()],
    insert: false,
  });

  const pathAIn = PaperOffset.offset(pathA, -radius) as paper.Path;
  const pathBIn = PaperOffset.offset(pathB, -radius) as paper.Path;

  const pathAOut = PaperOffset.offset(pathA, radius) as paper.Path;
  const pathBOut = PaperOffset.offset(pathB, radius) as paper.Path;

  const intersections = [
    ...pathAIn.getIntersections(pathBIn),
    ...pathAOut.getIntersections(pathBOut),
  ];

  if (intersections.length !== 1) {
    console.error(
      `Expected exactly 1 intersection, got ${intersections.length}`
    );
    return false;
  }

  const center = intersections[0].point;
  const circle = new Path.Circle({
    center,
    radius: radius,
    insert: false,
  });

  const locA = pathA.getNearestLocation(center);
  const locB = pathB.getNearestLocation(center);

  const centerLine = new Path.Line({
    from: center,
    to: segment.point,
    insert: false,
  });

  const crossings = centerLine.getCrossings(circle);

  if (crossings.length !== 1) {
    console.error(`Expected exactly 1 crossing, got ${crossings.length}`);
    return false;
  }

  const midPoint = crossings[0].point;

  const arc = new Path({
    strokeColor: "#999",
    insert: false,
  });
  arc.moveTo(locA.point);
  arc.arcTo(midPoint, locB.point);

  const segmentA = path.divideAt(path.getNearestLocation(locA.point));
  const segmentB = path.divideAt(path.getNearestLocation(locB.point));

  segmentA.handleOut = arc.firstSegment.handleOut;
  segmentB.handleIn = arc.lastSegment.handleIn;

  if (arc.segments.length > 2) {
    segment.point = arc.segments[1].point;
    segment.handleIn = arc.segments[1].handleIn;
    segment.handleOut = arc.segments[1].handleOut;
  } else {
    segment.remove();
  }

  return true;
}
