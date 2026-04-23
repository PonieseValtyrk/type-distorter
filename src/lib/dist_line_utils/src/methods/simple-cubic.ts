import paper from "paper";
import { isAlmostSmooth } from "../path-utils";
import { positiveModulo, rlerp, TMath } from "mathzz";
import { LineDef, Point } from "line-utils";
import { PointDef } from "line-utils/src/Point";
export function roundSegmentSimpleCubic(
  segment: paper.Segment,
  roundness: number
): boolean {
  if (roundness <= 0) {
    throw new Error("Roundness must be positive");
  }

  const prevSegment = segment.previous;
  const nextSegment = segment.next;

  if (!prevSegment || !nextSegment) {
    console.error("Can't round on first/last segment of opened path");
    return false;
  }

  const prevCurve = prevSegment.curve;
  const nextCurve = segment.curve;

  if (isAlmostSmooth(segment)) {
    console.warn("Can't round an already smooth segment");
    return false;
  }

  if (roundness >= prevCurve.length || roundness >= nextCurve.length) {
    console.error(
      "Roundness value can't exceed curve length before/after the segment"
    );
    return false;
  }

  const path: paper.Path = segment.path;
  const offset = segment.location.offset;

  const prevOffset = positiveModulo(offset - roundness, path.length);
  const nextOffset = positiveModulo(offset + roundness, path.length);

  const prevLocation = path.getLocationAt(prevOffset);
  const nextLocation = path.getLocationAt(nextOffset);

  const prevNewSegment: paper.Segment = path.divideAt(prevOffset);
  const nextNewSegment: paper.Segment = path.divideAt(nextOffset);

  const prevHandleOut = new Point(prevNewSegment.point)
    .vectorTo(segment.point)
    .lerpVector(2 / 3);

  const nextHandleIn = new Point(nextNewSegment.point)
    .vectorTo(segment.point)
    .lerpVector(2 / 3);

  prevNewSegment.handleOut = new paper.Point(prevHandleOut.x, prevHandleOut.y);
  nextNewSegment.handleIn = new paper.Point(nextHandleIn.x, nextHandleIn.y);

  segment.remove();

  return true;
}
