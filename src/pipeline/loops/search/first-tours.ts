// Loops to start the search from: past the clusters of the whole zone, of the areas around its richest sites, and of single
// clusters.
import type { LoopField, Tour } from './loop-field.ts';
import { SIGHT } from '../sight.ts';

/** Lists the sites around each site that a gatherer sees from there without leaving the line far. */
type Clusters = ReadonlyMap<number, readonly number[]>;

/** Sites that are this close to each other are one cluster, in yards. */
const CLUSTER_YARDS = 0.8 * SIGHT;
/** The richest areas have the most within this many seconds, and are at least this many seconds apart. */
const AREA_SECONDS = 60;
const APART_SECONDS = 120;
const AREA_COUNT = 6;
const AREA_SIZES = [40, 100, 200, 400];
const CLUSTER_COUNT = 4;
const FEWEST_STOPS = 3;
/** Where a stop or two are enough to see everything, the loop starts from this many of the sites instead. */
const CLOSE_STOPS = 8;

const findClusters = ({ connected, places }: LoopField): Clusters => {
  const isClose = (first: number, second: number): boolean => {
    const [from, to] = [places[first], places[second]];
    return from !== undefined && to !== undefined && Math.hypot(from[0] - to[0], from[1] - to[1]) < CLUSTER_YARDS;
  };
  return new Map(connected.map((site) => [site, connected.filter((other) => isClose(site, other))]));
};

/** Picks stops until every site is in sight of one: always the one with the most copper around it that no other stop sees. */
const coverSites = ({ sites }: LoopField, clusters: Clusters, area: readonly number[]): Tour => {
  const left = new Set(area);
  const getCopper = (site: number): number => sites[site]?.copper ?? 0;
  const copperAround = new Map(area.map((site) => [site, (clusters.get(site) ?? []).reduce((total, other) => total + (left.has(other) ? getCopper(other) : 0), 0)]));
  const stops: number[] = [];
  const seeSite = (site: number): void => {
    if (!left.delete(site)) return;
    for (const other of clusters.get(site) ?? []) {
      const copper = copperAround.get(other);
      if (copper !== undefined) copperAround.set(other, copper - getCopper(site));
    }
  };
  while (left.size > 0) {
    let [best, most] = [-1, -1];
    for (const [site, copper] of copperAround) if (copper > most) [best, most] = [site, copper];
    stops.push(best);
    copperAround.delete(best);
    for (const site of clusters.get(best) ?? []) seeSite(site);
    left.delete(best);
  }
  return stops;
};

/** Picks the first few sites with the most copper around them, leaving out those that are close to one before. */
const pickRichest = ({ connected, sites }: LoopField, count: number, listAround: (site: number) => readonly number[], isClose: (picked: number, site: number) => boolean): readonly number[] => {
  const ranked = connected.map((site) => ({ site, copper: listAround(site).reduce((total, other) => total + (sites[other]?.copper ?? 0), 0) })).sort((first, second) => second.copper - first.copper);
  const picked: number[] = [];
  for (const { site } of ranked) {
    if (picked.length >= count) break;
    if (!picked.some((other) => isClose(other, site))) picked.push(site);
  }
  return picked;
};

/** Lists the stops of the loops to start from. They aren't in a good order yet. */
const listFirstTours = (field: LoopField): readonly Tour[] => {
  const { connected, measureBetween } = field;
  const clusters = findClusters(field);
  const listArea = (center: number, seconds: number): readonly number[] => connected.filter((site) => measureBetween(center, site) <= seconds);
  const sortByWay = (center: number, area: readonly number[]): readonly number[] => area.toSorted((first, second) => measureBetween(center, first) - measureBetween(center, second));
  const centers = pickRichest(field, AREA_COUNT, (site) => listArea(site, AREA_SECONDS), (picked, site) => measureBetween(picked, site) < APART_SECONDS);
  const areas = centers.flatMap((center) =>
    AREA_SIZES.map((seconds) => sortByWay(center, listArea(center, seconds))).filter((area) => area.length >= FEWEST_STOPS && area.length < connected.length),
  );
  const middles = pickRichest(field, CLUSTER_COUNT, (site) => clusters.get(site) ?? [], (picked, site) => clusters.get(picked)?.includes(site) ?? false);
  const single = middles.map((middle) => sortByWay(middle, clusters.get(middle) ?? []));
  return [connected, ...areas, ...single]
    .map((area) => {
      const stops = coverSites(field, clusters, area);
      return stops.length >= FEWEST_STOPS ? stops : area.slice(0, CLOSE_STOPS);
    })
    .filter((stops) => stops.length >= FEWEST_STOPS);
};

export { FEWEST_STOPS, listFirstTours };
