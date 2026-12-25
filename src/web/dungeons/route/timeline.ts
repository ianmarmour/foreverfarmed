// When a run is where. The group walks out of the middle of one pull, along the way, into the middle of the next, and stands
// still while it fights.
import type { DungeonPoint } from '../../../schema/dungeon-map.ts';
import { sumBy } from '../../../domain/statistics.ts';
import type { Route, RoutePull } from './route.ts';

/** Where the group is at one time. */
interface TrackPoint {
  readonly point: DungeonPoint;
  /** Seconds since the start of the run. */
  readonly time: number;
  /** The part of the map that it is on, from 0. */
  readonly part: number;
}

/** When a pull's fight starts and ends, in seconds since the start of the run. */
interface FightTime {
  readonly start: number;
  readonly end: number;
}

/** A whole run by time. */
interface Timeline {
  readonly fights: readonly FightTime[];
  /** How long the run takes. */
  readonly end: number;
  readonly track: readonly TrackPoint[];
}

/** A point of the way. */
interface WayPoint {
  readonly point: DungeonPoint;
  /** Yards along the way, without the climbs. */
  readonly yards: number;
  readonly part: number;
}

/** A place where the group stands still, or where it starts or ends. */
interface Halt extends WayPoint, FightTime {
  /** Where on the way it is. */
  readonly at: number;
  /** How far around its middle it reaches, in yards. */
  readonly reach: number;
  /** How far its middle is from the way, in yards. */
  readonly aside: number;
  /** Whether the run is over here, instead of at a pull. */
  readonly isEnd: boolean;
}

/** Room around the mobs of a pull, in yards. */
const ROOM = 7;

const measureFlat = (first: DungeonPoint, second: DungeonPoint): number => Math.hypot(first.east - second.east, first.south - second.south);

const findMean = (values: readonly number[]): number => sumBy(values, (value) => value) / Math.max(1, values.length);

const findMiddle = (points: readonly DungeonPoint[]): DungeonPoint => ({
  east: findMean(points.map(({ east }) => east)),
  south: findMean(points.map(({ south }) => south)),
  height: findMean(points.map(({ height }) => height)),
});

/** The part of the map that a point of the way is on. */
const findPart = (partStarts: readonly number[], at: number): number => Math.max(0, partStarts.findLastIndex((start) => at >= start));

const measureWay = ({ way, partStarts }: Route): readonly WayPoint[] => {
  let yards = 0;
  return way.map((point, at) => {
    yards += measureFlat(point, way[at - 1] ?? point);
    return { point, yards, part: findPart(partStarts, at) };
  });
};

/** The spots of a pull's mobs, or its point on the way when nobody knows them. */
const listPullPoints = ({ way }: Route, { at, dots }: RoutePull): readonly DungeonPoint[] =>
  dots.length > 0 ? dots.map(({ point }) => point) : way.slice(at, at + 1);

const timeFights = ({ pulls, walkSeconds }: Route): readonly FightTime[] => {
  let fought = 0;
  return pulls.map(({ at, seconds }) => {
    const start = fought + (walkSeconds[at] ?? 0);
    fought += seconds;
    return { start, end: start + seconds };
  });
};

/** The start of the run, its pulls, and its end. */
const listHalts = (route: Route, wayPoints: readonly WayPoint[], fights: readonly FightTime[], end: number): readonly Halt[] => {
  const first = wayPoints[0];
  const last = wayPoints.at(-1);
  if (!first || !last) return [];
  const pulls = route.pulls.flatMap((pull, index): Halt[] => {
    const onWay = wayPoints[pull.at];
    const fight = fights[index];
    if (!onWay || !fight) return [];
    const point = findMiddle(listPullPoints(route, pull));
    const reach = ROOM + Math.max(0, ...pull.dots.map((dot) => measureFlat(dot.point, point)));
    return [{ ...onWay, ...fight, at: pull.at, point, reach, aside: measureFlat(point, onWay.point), isEnd: false }];
  });
  return [
    { ...first, start: 0, end: 0, at: 0, reach: 0, aside: 0, isEnd: false },
    ...pulls,
    { ...last, start: end, end, at: wayPoints.length - 1, reach: 0, aside: 0, isEnd: true },
  ];
};

/** Whether a point of the way is clear of a halt. One beside the way is passed in a bend, not walked into and back out of. */
const isClear = (wayPoint: WayPoint, halt: Halt): boolean =>
  measureFlat(wayPoint.point, halt.point) > halt.reach && Math.abs(wayPoint.yards - halt.yards) > halt.aside;

/**
 * The walk from one halt to the next, which takes the time between them at an even speed. A run whose way ends at its last
 * pull is over there, without another step.
 */
const createLeg = (wayPoints: readonly WayPoint[], from: Halt, to: Halt): readonly TrackPoint[] => {
  const between = wayPoints.slice(from.at + 1, to.at + 1);
  const start = between.findIndex((wayPoint) => isClear(wayPoint, from));
  const end = to.isEnd ? between.length : between.findLastIndex((wayPoint) => isClear(wayPoint, to)) + 1;
  const leg = [...(start === -1 ? [] : between.slice(start, end)), ...(to.isEnd ? [] : [to])];
  const steps = leg.map(({ point }, index) => measureFlat(point, (leg[index - 1] ?? from).point));
  const length = sumBy(steps, (step) => step);
  let walked = 0;
  return leg.map(({ point, part }, index) => {
    walked += steps[index] ?? 0;
    return { point, part, time: from.end + (length > 0 ? walked / length : 1) * (to.start - from.end) };
  });
};

const createTimeline = (route: Route): Timeline => {
  const wayPoints = measureWay(route);
  const fights = timeFights(route);
  const end = sumBy(route.pulls, ({ seconds }) => seconds) + (route.walkSeconds.at(-1) ?? 0);
  const halts = listHalts(route, wayPoints, fights, end);
  const track = halts.flatMap((halt, index) => {
    const from = halts[index - 1];
    const leaving = { point: halt.point, time: halt.end, part: halt.part };
    if (!from) return [leaving];
    const leg = createLeg(wayPoints, from, halt);
    return halt.end > halt.start ? [...leg, leaving] : leg;
  });
  return { fights, end, track };
};

/** Where the group is at a time, and the points of the track before and after it. */
interface GroupPlace extends TrackPoint {
  /** The index in the track of the last point that it has passed. */
  readonly passed: number;
}

const mix = (from: number, to: number, share: number): number => from + (to - from) * share;

const findGroup = ({ track }: Timeline, time: number): GroupPlace | null => {
  const passed = Math.max(0, track.findLastIndex((entry, index) => index < track.length - 1 && entry.time <= time));
  const from = track[passed];
  if (!from) return null;
  const to = track[passed + 1] ?? from;
  const share = Math.max(0, Math.min(1, (time - from.time) / Math.max(0.01, to.time - from.time)));
  const point = {
    east: mix(from.point.east, to.point.east, share),
    south: mix(from.point.south, to.point.south, share),
    height: mix(from.point.height, to.point.height, share),
  };
  return { point, time, part: from.part, passed };
};

/** How many pulls are over at a time. The next one is the pull that is on, or that the group walks to. */
const countDone = ({ fights }: Timeline, time: number): number => (time > 0 ? fights.filter(({ end }) => time >= end).length : 0);

const isFighting = ({ fights }: Timeline, time: number): boolean => fights.some(({ start, end }) => time >= start && time < end);

export { countDone, createTimeline, findGroup, findMean, findPart, isFighting, listPullPoints, measureFlat };
export type { FightTime, GroupPlace, Timeline, TrackPoint };
