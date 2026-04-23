import paper from "paper";
import { Line, Point } from "line-utils";

export function isAlmostSmooth(segment: paper.Segment): boolean {
  const prev = segment.previous;
  const next = segment.next;

  if (!prev || !next) {
    throw new Error(
      "Can't check smoothness of first/last segment of opened path"
    );
  }

  const prevCurve = segment.previous.curve;
  const nextCurve = segment.curve;

  const prevP1 = new Point(prevCurve.point1);
  const prevP2 = new Point(prevCurve.point2);
  const nextP1 = new Point(nextCurve.point1);
  const nextP2 = new Point(nextCurve.point2);

  const prevH1 = prevP1.vectorTo(prevCurve.handle1);
  const prevH2 = prevP2.vectorTo(prevCurve.handle2);
  const nextH1 = nextP1.vectorTo(nextCurve.handle1);
  const nextH2 = nextP2.vectorTo(nextCurve.handle2);

  const line1 = prevCurve.isStraight()
    ? new Line(prevP1, prevP2)
    : prevCurve.handle2.isZero()
    ? new Line(prevP2, prevH1)
    : new Line(prevP2, prevH2);

  const line2 = nextCurve.isStraight()
    ? new Line(nextP1, nextP2)
    : nextCurve.handle1.isZero()
    ? new Line(nextP1, nextH2)
    : new Line(nextP1, nextH1);

  return line1.isExtensionOf(line2);
}
