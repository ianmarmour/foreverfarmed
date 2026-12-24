// Decides which sites belong to the same pool. A gathered node comes back somewhere in its pool.
import { type WorldPlace, findWorldPlace } from '../../domain/zone.ts';
import type { ClassicSpawn } from '../sources/classic.ts';
import type { MapPoint } from '../sources/npc.ts';
import { findClosestSpawn } from './sites.ts';
import { type SpawnPools, findLimitedPool } from './spawn-pools.ts';
import type { ZoneArea } from './zone-maps.ts';

/** A site by its place in the list, and where it is. */
interface PlacedSite {
  readonly index: number;
  readonly place: WorldPlace;
}

/** A group of sites is split in half until it has fewer than this many times the sites of a typical pool. */
const MOST_POOLS_A_GROUP = 1.5;

const measureWidth = (sites: readonly PlacedSite[], axis: keyof WorldPlace): number => {
  const values = sites.map(({ place }) => place[axis]);
  return Math.max(...values) - Math.min(...values);
};

/** Splits sites into groups of neighbors, each about as large as a typical pool. */
const splitSites = (sites: readonly PlacedSite[], poolSize: number): readonly (readonly PlacedSite[])[] => {
  if (sites.length < poolSize * MOST_POOLS_A_GROUP) return [sites];
  const axis = measureWidth(sites, 'north') > measureWidth(sites, 'west') ? 'north' : 'west';
  const sorted = sites.toSorted((first, second) => first.place[axis] - second.place[axis]);
  const middle = sorted.length >> 1;
  return [...splitSites(sorted.slice(0, middle), poolSize), ...splitSites(sorted.slice(middle), poolSize)];
};

/**
 * The pool of each site of one node, counted from 0, or null when they are all in one. It is the pool of the closest 1.12
 * spawn. Where the 1.12 game had no pools, neighbors make one: a spawn's closest neighbor is in its own pool 88% of the time,
 * and 31% would be chance.
 */
const assignPools = (area: ZoneArea, sites: readonly MapPoint[], spawns: readonly ClassicSpawn[], spawnPools: SpawnPools, poolSize: number): readonly number[] | null => {
  const limited = spawns.filter((spawn) => findLimitedPool(spawnPools, spawn) !== 0).toReversed();
  const groups = splitSites(sites.map((site, index) => ({ index, place: findWorldPlace(area.box, site) })), poolSize);
  const poolIds = sites.map((site, index) => {
    const spawn = findClosestSpawn(area, site, limited, Infinity);
    return spawn ? findLimitedPool(spawnPools, spawn) : groups.findIndex((group) => group.some((other) => other.index === index));
  });
  const names = [...new Set(poolIds)];
  return names.length > 1 ? poolIds.map((poolId) => names.indexOf(poolId)) : null;
};

export { assignPools };
