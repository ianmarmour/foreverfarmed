// The area around the mobs of a pull.
import type { ScreenPoint } from '../../maps/gestures.ts';

/** Points closer than this count as one, in pixels. */
const SAME_PLACE = 0.5;

/** More than 0 when the turn from one point over the next to a third goes one way, and less when it goes the other. */
const measureTurn = (first: ScreenPoint, second: ScreenPoint, third: ScreenPoint): number =>
  (second.x - first.x) * (third.y - first.y) - (second.y - first.y) * (third.x - first.x);

/** One side of a hull, from points in order. */
const findSide = (points: readonly ScreenPoint[]): readonly ScreenPoint[] => {
  const side: ScreenPoint[] = [];
  for (const point of points) {
    while (side.length > 1) {
      const [before, last] = side.slice(-2);
      if (before && last && measureTurn(before, last, point) > 0) break;
      side.pop();
    }
    side.push(point);
  }
  return side.slice(0, -1);
};

/** The corners of the smallest shape without dents around some points, clockwise on the screen. */
const findHull = (points: readonly ScreenPoint[]): readonly ScreenPoint[] => {
  const sorted = points.toSorted((first, second) => first.x - second.x || first.y - second.y);
  if (sorted.length < 3) return sorted;
  return [...findSide(sorted), ...findSide(sorted.toReversed())];
};

const measureDistance = (first: ScreenPoint, second: ScreenPoint): number => Math.hypot(first.x - second.x, first.y - second.y);

/** The angle straight out from an edge. */
const findOutward = (from: ScreenPoint, to: ScreenPoint): number => Math.atan2(from.x - to.x, to.y - from.y);

/** The area around some points and `reach` pixels beyond them, with round corners. */
const createArea = (points: readonly ScreenPoint[], reach: number): Path2D => {
  const hull = findHull(points);
  const path = new Path2D();
  const [first] = hull;
  if (!first) return path;
  if (hull.every((corner) => measureDistance(corner, first) < SAME_PLACE)) path.arc(first.x, first.y, reach, 0, 2 * Math.PI);
  else {
    for (const [index, corner] of hull.entries()) {
      const before = hull.at(index - 1) ?? first;
      const after = hull[(index + 1) % hull.length] ?? first;
      path.arc(corner.x, corner.y, reach, findOutward(before, corner), findOutward(corner, after));
    }
  }
  path.closePath();
  return path;
};

export { createArea, findHull, measureDistance };
