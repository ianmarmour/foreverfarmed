// Where the rider is on a loop.
import type { LinePoint } from './line.ts';
import type { RouteStop, TimedPoint } from './route.ts';

/** The rider on the map. */
interface Rider extends LinePoint {
  /** Where it faces, in degrees: 0 is east, and 90 is south. */
  readonly angle: number;
}

/** Pixels that one line unit takes on the screen, across and down. */
interface LineScale {
  readonly x: number;
  readonly y: number;
}

/** The rider faces the point this many pixels ahead. The next point alone can be too close to show the direction. */
const AHEAD = 8;

/** The index of the point that the rider gets to next. */
const findNextPoint = (points: readonly TimedPoint[], time: number): number => {
  const next = points.findIndex((point) => point.time >= time);
  return next < 0 ? points.length - 1 : Math.max(1, next);
};

/** Where the rider is after some seconds of the lap. */
const findRiderPoint = (points: readonly TimedPoint[], time: number): LinePoint => {
  const next = findNextPoint(points, time);
  const [from, to] = [points[next - 1], points[next]];
  if (!from || !to) return { x: 0, y: 0 };
  const share = to.time > from.time ? Math.min(1, Math.max(0, (time - from.time) / (to.time - from.time))) : 0;
  return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
};

/** The rider after some seconds of the lap. At the end of the lap it faces the start of the next one. */
const findRider = (points: readonly TimedPoint[], time: number, scale: LineScale): Rider => {
  const place = findRiderPoint(points, time);
  const next = findNextPoint(points, time);
  const isAhead = ({ x, y }: LinePoint): boolean => Math.hypot((x - place.x) * scale.x, (y - place.y) * scale.y) >= AHEAD;
  const ahead = points.find((point, index) => index >= next && isAhead(point)) ?? points.find(isAhead) ?? place;
  return { ...place, angle: (Math.atan2((ahead.y - place.y) * scale.y, (ahead.x - place.x) * scale.x) * 180) / Math.PI };
};

/** The line that the rider has behind it. */
const listDone = (points: readonly TimedPoint[], time: number): LinePoint[] => {
  const { x, y } = findRiderPoint(points, time);
  const next = points.findIndex((point) => point.time > time);
  return [...points.slice(0, next < 0 ? points.length : next), { x: Math.round(x), y: Math.round(y) }];
};

/** The site that the rider gets to next, which is the first one at the end of the lap. */
const findNextSite = (stops: readonly RouteStop[], time: number): number | null => (stops.find((stop) => stop.time > time) ?? stops[0])?.site ?? null;

export { findNextSite, findRider, findRiderPoint, listDone };
export type { LineScale, Rider };
