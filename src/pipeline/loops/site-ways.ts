// The quickest ways between the sites of a zone. A way can lead past other sites (Dijkstra's algorithm over the paths).
import { countTo } from '../requests/batch.ts';
import type { SiteLeg, ZonePaths } from '../paths/paths-file.ts';
import { SWIM_SPEED } from '../paths/rider.ts';
import { createQueue } from '../requests/queue.ts';
import type { GatherSite } from './gather-sites.ts';

/** The quickest ways between all sites where a gatherer stops, by the index of each in the list of those sites. */
interface SiteWays {
  /** Seconds from each site to each other one, or `Infinity` when there is no way. */
  readonly seconds: readonly Float64Array[];
  /** For the way from each site, the index in the zone's `sites` of the one before each, or -1. */
  readonly previous: readonly Int32Array[];
}

/** One leg on a way between two sites. */
type WayStep = SiteLeg;

type ZoneLegs = ZonePaths['legs'][number];

const measureLeg = ({ rideYards, swimYards, mobSeconds }: SiteLeg, speed: number): number => rideYards / speed + swimYards / SWIM_SPEED + mobSeconds;

/** Finds the ways from one site of the zone to all others. */
const findWaysFrom = (start: number, legs: ReadonlyMap<number, readonly (readonly [site: number, seconds: number])[]>, siteCount: number) => {
  const seconds = new Float64Array(siteCount).fill(Infinity);
  const previous = new Int32Array(siteCount).fill(-1);
  const isDone = new Uint8Array(siteCount);
  const queue = createQueue();
  seconds[start] = 0;
  queue.push(start, 0);
  for (let site = queue.pop(); site !== null; site = queue.pop()) {
    if (isDone[site] === 1) continue;
    isDone[site] = 1;
    for (const [next, legSeconds] of legs.get(site) ?? []) {
      const total = (seconds[site] ?? 0) + legSeconds;
      if (total >= (seconds[next] ?? 0)) continue;
      seconds[next] = total;
      previous[next] = site;
      queue.push(next, total);
    }
  }
  return { seconds, previous };
};

const createSiteWays = (legs: ZoneLegs, speed: number, sites: readonly GatherSite[], siteCount: number): SiteWays => {
  const timed = new Map([...legs].map(([from, list]) => [from, list.map((leg) => [leg.site, measureLeg(leg, speed)] as const)]));
  const ways = sites.map(({ index }) => findWaysFrom(index, timed, siteCount));
  return { seconds: ways.map(({ seconds }) => Float64Array.from(sites, ({ index }) => seconds[index] ?? Infinity)), previous: ways.map(({ previous }) => previous) };
};

/** Lists the legs of the way between two sites. */
const listWaySteps = ({ previous }: SiteWays, legs: ZoneLegs, sites: readonly GatherSite[], from: number, to: number): readonly WayStep[] => {
  const [start, before] = [sites[from]?.index ?? -1, previous[from]];
  const steps: WayStep[] = [];
  for (let site = sites[to]?.index ?? -1; site !== start && site >= 0; site = before?.[site] ?? -1) {
    const leg = legs.get(before?.[site] ?? -1)?.find((other) => other.site === site);
    if (leg) steps.push(leg);
  }
  return steps.reverse();
};

/** Finds the group of sites that can all reach each other and earns the most. A loop can't lead into a pocket without a way out. */
const findConnected = ({ seconds }: SiteWays, sites: readonly GatherSite[]): readonly number[] => {
  const groups: number[] = [];
  const canGo = (from: number, to: number): boolean => Number.isFinite(seconds[from]?.[to] ?? Infinity);
  for (const site of countTo(sites.length)) {
    if (groups[site] !== undefined) continue;
    for (let other = site; other < sites.length; other += 1) if (groups[other] === undefined && canGo(site, other) && canGo(other, site)) groups[other] = site;
  }
  const measureCopper = (members: readonly number[]): number => members.reduce((total, site) => total + (sites[site]?.copper ?? 0), 0);
  const members = [...Map.groupBy(countTo(sites.length), (site) => groups[site] ?? site).values()];
  return members.toSorted((first, second) => measureCopper(second) - measureCopper(first))[0] ?? [];
};

export { createSiteWays, findConnected, listWaySteps };
export type { SiteWays, WayStep, ZoneLegs };
