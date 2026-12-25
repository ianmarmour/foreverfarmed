// Everything about a zone that a loop is measured with: the sites, the ways between them, and what comes into sight on each.
import { type GatherPool, type GatherSite, type LoopSettings, type ZoneFacts, createGatherSites } from '../gather-sites.ts';
import { type Detour, type YardPlace, findWaySites } from '../sight.ts';
import { type SiteWays, type WayStep, type ZoneLegs, createSiteWays, findConnected, listWaySteps } from '../site-ways.ts';

/** The stops of a closed loop, as indexes in the field's `sites`. */
type Tour = readonly number[];

interface LoopField {
  readonly pools: readonly GatherPool[];
  readonly sites: readonly GatherSite[];
  /** The sites that a loop can go to, as indexes in `sites`. All of them can reach each other. */
  readonly connected: readonly number[];
  readonly places: readonly YardPlace[];
  readonly layerSwaps: number;
  /** Measures the seconds from one site to another. */
  readonly measureWay: (from: number, to: number) => number;
  /** Measures the seconds between two sites, as the average of both directions. */
  readonly measureBetween: (first: number, second: number) => number;
  /** Lists the closest other sites. */
  readonly listClosest: (site: number) => readonly number[];
  /** Lists the sites that come into sight on the way from one site to another. */
  readonly listSeen: (from: number, to: number) => readonly Detour[];
  readonly listSteps: (from: number, to: number) => readonly WayStep[];
  /** Creates the line from one site to another, as x and y in turn. */
  readonly createLine: (from: number, to: number) => readonly number[];
}

/** The ways that several settings share. */
interface SharedWays {
  readonly ways: SiteWays;
  /** The sites in sight of each way, by the way's number. */
  readonly seen: Map<number, readonly Detour[]>;
}

/** Keeps the ways of a zone, by the settings and the sites that they depend on. Finding them takes most of the time. */
type WayMemory = Map<string, SharedWays>;

const CLOSEST_COUNT = 8;
/** Lines count in hundredths of a percent of the map, and places in percent. */
const LINE_PARTS = 10_000;

const findSharedWays = (memory: WayMemory, legs: ZoneLegs, { speed, fall }: LoopSettings, sites: readonly GatherSite[], siteCount: number): SharedWays => {
  const name = `${speed}|${fall}|${sites.map(({ index }) => index).join(',')}`;
  const shared = memory.get(name) ?? { ways: createSiteWays(legs, speed, sites, siteCount), seen: new Map() };
  memory.set(name, shared);
  return shared;
};

/** Joins the lines of some steps. Each one starts where the last one ended. */
const joinLines = (steps: readonly WayStep[], lines: readonly (readonly number[])[]): readonly number[] =>
  steps.reduce<number[]>((joined, { line }) => {
    const points = lines[line] ?? [];
    joined.push(...(joined.length > 0 ? points.slice(2) : points));
    return joined;
  }, []);

/** Creates a function that remembers the closest sites of each site. */
const createClosestList = (connected: readonly number[], measureBetween: (first: number, second: number) => number): ((site: number) => readonly number[]) => {
  const known = new Map<number, readonly number[]>();
  const findClosest = (site: number): readonly number[] =>
    connected.filter((other) => other !== site).sort((first, second) => measureBetween(site, first) - measureBetween(site, second)).slice(0, CLOSEST_COUNT);
  return (site) => {
    const closest = known.get(site) ?? findClosest(site);
    known.set(site, closest);
    return closest;
  };
};

/** Reads a zone for some settings, or returns null when there are less than two sites to ride between. */
const createLoopField = (facts: ZoneFacts, settings: LoopSettings, memory: WayMemory): LoopField | null => {
  const { zone, paths, lines } = facts;
  const { pools, sites } = createGatherSites(facts, settings);
  const legs = paths.legs[settings.fall] ?? paths.legs[0] ?? new Map();
  const { ways, seen } = findSharedWays(memory, legs, settings, sites, zone.sites.length);
  const connected = findConnected(ways, sites);
  if (connected.length < 2) return null;
  const { seconds } = ways;
  const measureWay = (from: number, to: number): number => seconds[from]?.[to] ?? Infinity;
  const measureBetween = (first: number, second: number): number => (measureWay(first, second) + measureWay(second, first)) / 2;
  const [south, east, north, west] = zone.box;
  const [width, height] = [(west - east) / LINE_PARTS, (north - south) / LINE_PARTS];
  const places = sites.map(({ index }): YardPlace => [(zone.sites[index]?.x ?? 0) * 100 * width, (zone.sites[index]?.y ?? 0) * 100 * height]);
  const listSteps = (from: number, to: number): readonly WayStep[] => listWaySteps(ways, legs, sites, from, to);
  const createLine = (from: number, to: number): readonly number[] => joinLines(listSteps(from, to), lines);
  const candidates = connected.filter((site) => (sites[site]?.copper ?? 0) > 0);
  const listSeen = (from: number, to: number): readonly Detour[] => {
    const name = Math.min(from, to) * sites.length + Math.max(from, to);
    const known = seen.get(name) ?? findWaySites({ from, to, line: createLine(from, to), scale: [width, height], places, candidates, measureBetween, speed: settings.speed });
    seen.set(name, known);
    return known;
  };
  return { pools, sites, connected, places, layerSwaps: settings.layerSwaps, measureWay, measureBetween, listClosest: createClosestList(connected, measureBetween), listSeen, listSteps, createLine };
};

export { createLoopField };
export type { LoopField, Tour, WayMemory };
