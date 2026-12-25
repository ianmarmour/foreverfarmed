// A loop as its map shows it: the line with the time at each of its points, and the spots beside it.
import type { NodeCatalog, NodeSite, Profession, ZoneNodes } from '../../../schema/gathering.ts';
import type { LoopPath, LoopStop } from '../../../schema/loop.ts';
import { WORDS } from '../words.ts';
import { type LinePoint, simplifyLine, smoothLine } from './line.ts';

/** A point of the line, and when the rider is there. */
interface TimedPoint extends LinePoint {
  /** Seconds since the start of the lap. */
  readonly time: number;
}

/** Where the rider turns off the line. */
interface RouteStop {
  readonly time: number;
  /** The site's index in the zone's `sites`. */
  readonly site: number;
}

/** A spot where something can grow. */
interface LoopSpot {
  readonly site: number;
  /** Its place in percent of the zone map. */
  readonly x: number;
  readonly y: number;
  /** Whether the loop passes it. */
  readonly isInSight: boolean;
  /** What can grow there. */
  readonly title: string;
}

/** Everything that the map of a loop shows. */
interface LoopRoute {
  readonly zone: Pick<ZoneNodes, 'mapId' | 'box'>;
  readonly points: readonly TimedPoint[];
  readonly stops: readonly RouteStop[];
  /** Seconds that a lap takes. */
  readonly end: number;
  readonly spots: readonly LoopSpot[];
}

/** What {@link createLoopRoute} works with. */
interface LoopRouteOptions {
  readonly path: LoopPath;
  readonly zone: ZoneNodes;
  readonly types: NodeCatalog['types'];
  readonly profession: Profession;
  readonly findItemName: (itemId: number) => string;
}

/** Paths step from square to square of a grid of 4 yards. What is finer than a square and a half comes from the grid. */
const STEP_YARDS = 6.25;
/** Points of a line across the whole map. */
const LINE_UNITS = 10_000;

const readLine = (line: readonly number[]): LinePoint[] =>
  Array.from({ length: Math.floor(line.length / 2) }, (_, index) => ({ x: line[2 * index] ?? 0, y: line[2 * index + 1] ?? 0 }));

/** Yards from one line unit to the next. */
const findUnitYards = ([minNorth, minWest, maxNorth, maxWest]: ZoneNodes['box']): number => Math.max(maxWest - minWest, maxNorth - minNorth) / LINE_UNITS;

/** Sets the time at each point. The rider never stands still, so gathering makes the way to the next stop slower. */
const timeStops = (stops: readonly LoopStop[], unitYards: number): Pick<LoopRoute, 'points' | 'stops' | 'end'> => {
  const points: TimedPoint[] = [];
  const times: RouteStop[] = [];
  let time = 0;
  for (const { site, gatherSeconds, rideSeconds, line } of stops) {
    const curve = smoothLine(simplifyLine(readLine(line), STEP_YARDS / unitYards));
    if (curve.length === 0) continue;
    const distances = curve.map(({ x, y }, index) => Math.hypot(x - (curve[index - 1]?.x ?? x), y - (curve[index - 1]?.y ?? y)));
    const length = distances.reduce((total, distance) => total + distance, 0);
    times.push({ time, site });
    for (const [index, point] of curve.entries()) {
      time += length > 0 ? ((distances[index] ?? 0) / length) * (rideSeconds + gatherSeconds) : 0;
      points.push({ ...point, time });
    }
  }
  return { points, stops: times, end: time };
};

/** What can grow at a site: herbs by what they give, and veins by their own names. */
const listGrowth = ({ nodeIds }: NodeSite, { types, profession, findItemName }: LoopRouteOptions): string[] => {
  const names = nodeIds.flatMap((nodeId) => {
    const type = types.get(nodeId);
    if (type?.profession !== profession) return [];
    const herb = profession === 'herbalism' ? type.yields[0] : undefined;
    return [herb ? findItemName(herb.itemId) : type.name];
  });
  return [...new Set(names)];
};

const listSpots = (options: LoopRouteOptions): LoopSpot[] => {
  const inSight = new Set(options.path.sitesInSight);
  return options.zone.sites.flatMap((place, site) => {
    const growth = listGrowth(place, options);
    if (growth.length === 0) return [];
    return [{ site, x: place.x, y: place.y, isInSight: inSight.has(site), title: `${WORDS[options.profession].can}: ${growth.join(', ')}` }];
  });
};

const createLoopRoute = (options: LoopRouteOptions): LoopRoute => {
  const { path, zone } = options;
  return { zone, ...timeStops(path.stops, findUnitYards(zone.box)), spots: listSpots(options) };
};

/** A line as the `points` of an SVG shape. */
const formatLine = (points: readonly LinePoint[]): string => points.map(({ x, y }) => `${x},${y}`).join(' ');

export { LINE_UNITS, createLoopRoute, formatLine };
export type { LoopRoute, LoopRouteOptions, LoopSpot, RouteStop, TimedPoint };
