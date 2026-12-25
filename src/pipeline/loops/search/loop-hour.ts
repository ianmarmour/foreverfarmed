// What an hour on a loop earns while its lines are still being chosen.
import { calculateLapPace, countFinds } from '../../../domain/loop.ts';
import { HOUR } from '../../../domain/farm.ts';
import { sumBy } from '../../../domain/statistics.ts';
import { countTo } from '../../requests/batch.ts';
import type { GatherPool } from '../gather-sites.ts';
import type { LoopField, Tour } from './loop-field.ts';

/** A leg from which a site is in sight, and the seconds of the detour from there. */
interface LegDetour {
  readonly seconds: number;
  /** The leg's place in the tour. */
  readonly leg: number;
}

/** Looks up about how many copper a pool earns in an hour, when some of its nodes are picked for a loop's sites. */
type EstimatePool = (pool: number, nodesInSight: number) => number;

/** A loop, and what an hour on it earns. */
interface LoopHour {
  readonly tour: Tour;
  readonly copper: number;
  readonly lapSeconds: number;
  /** The part of a lap that is spent riding. */
  readonly rideSeconds: number;
  /** Copper that a node has to earn for each second it takes. The gatherer leaves the others. */
  readonly leastPay: number;
  /** Copper that each second of a shorter lap would bring. */
  readonly secondPay: number;
  /** For each pool, how many of its nodes are up on average at the sites that the gatherer goes to while it is full. */
  readonly nodesInSight: readonly number[];
  /** For each pool, the share of those nodes that are really up when the gatherer comes by. */
  readonly shareUp: readonly number[];
  /** Where each site is in sight from, with the shortest detour first. */
  readonly detours: ReadonlyMap<number, readonly LegDetour[]>;
  /** Estimates a pool for laps as long as now, and for laps that are a fifth shorter. */
  readonly estimate: EstimatePool;
  readonly estimateShorter: EstimatePool;
}

/** Each estimate is looked up in a table of this many shares of a pool. */
const TABLE_PARTS = 64;
const SHORTER = 0.2;

/** Whether a node earns enough for the seconds that it takes. */
const isWorthwhile = (pool: GatherPool | undefined, seconds: number, leastPay: number): boolean => pool !== undefined && pool.copper > 0 && pool.copper >= leastPay * seconds;

const measureRide = ({ measureWay }: LoopField, tour: Tour): number => tour.reduce((total, site, index) => total + measureWay(site, tour[(index + 1) % tour.length] ?? site), 0);

/** Turns a loop around when that is quicker. Drops make some ways shorter in one direction. */
const chooseDirection = (field: LoopField, tour: Tour): Tour => {
  const reversed = tour.toReversed();
  return measureRide(field, reversed) < measureRide(field, tour) ? reversed : tour;
};

const listDetours = (field: LoopField, tour: Tour): ReadonlyMap<number, readonly LegDetour[]> => {
  const detours = new Map<number, LegDetour[]>();
  for (const [leg, stop] of tour.entries()) {
    for (const { site, seconds } of field.listSeen(stop, tour[(leg + 1) % tour.length] ?? stop)) {
      const known = detours.get(site);
      if (known) known.push({ seconds, leg });
      else detours.set(site, [{ seconds, leg }]);
    }
  }
  for (const list of detours.values()) if (list.length > 1) list.sort((first, second) => first.seconds - second.seconds);
  return detours;
};

/** Creates a table for estimates with laps of some length. Counting what is found takes too long for each change of a loop. */
const createEstimate = ({ pools, layerSwaps }: LoopField, lapSeconds: number): EstimatePool => {
  const tables = new Map<number, Float64Array>();
  const createTable = (respawnSeconds: number): Float64Array =>
    Float64Array.from(countTo(TABLE_PARTS + 2), (part) => countFinds({ shareInSight: Math.min(1, part / TABLE_PARTS), respawnSeconds }, lapSeconds, layerSwaps));
  for (const { respawnSeconds } of pools) if (!tables.has(respawnSeconds)) tables.set(respawnSeconds, createTable(respawnSeconds));
  const tableOf = pools.map(({ respawnSeconds }) => tables.get(respawnSeconds));
  return (index, nodesInSight) => {
    const [pool, table] = [pools[index], tableOf[index]];
    if (!pool || !table) return 0;
    const share = pool.nodesUp > 0 ? Math.max(0, Math.min(1, nodesInSight / pool.nodesUp)) * TABLE_PARTS : 0;
    const part = Math.floor(share);
    const [low, high] = [table[part] ?? 0, table[part + 1] ?? 0];
    return pool.nodesUp * pool.copper * (low + (share - part) * (high - low));
  };
};

/** Measures an hour on a loop whose gatherer leaves the nodes that earn less than `leastPay` for each second. */
const measureHour = (field: LoopField, tour: Tour, leastPay: number): LoopHour => {
  const { pools, sites, layerSwaps } = field;
  const rideSeconds = measureRide(field, tour);
  const detours = listDetours(field, tour);
  const nodesInSight = pools.map(() => 0);
  const nodeSeconds = pools.map(() => 0);
  for (const [site, [shortest]] of detours) {
    for (const { pool, chance, seconds } of sites[site]?.nodes ?? []) {
      const total = seconds + (shortest?.seconds ?? 0);
      if (!isWorthwhile(pools[pool], total, leastPay)) continue;
      nodesInSight[pool] = (nodesInSight[pool] ?? 0) + chance;
      nodeSeconds[pool] = (nodeSeconds[pool] ?? 0) + chance * total;
    }
  }
  const patches = pools.map(({ nodesUp, respawnSeconds }, index) => {
    const nodes = nodesInSight[index] ?? 0;
    return { nodesUp, respawnSeconds, shareInSight: nodesUp > 0 ? Math.min(1, nodes / nodesUp) : 0, secondsPerNode: nodes > 0 ? (nodeSeconds[index] ?? 0) / nodes : 0 };
  });
  const { lapSeconds, nodesPerHour } = calculateLapPace(rideSeconds, patches, layerSwaps);
  const [estimate, estimateShorter] = [createEstimate(field, lapSeconds), createEstimate(field, lapSeconds * (1 - SHORTER))];
  const gain = nodesInSight.reduce((total, nodes, pool) => total + estimateShorter(pool, nodes) - estimate(pool, nodes), 0);
  return {
    tour,
    copper: sumBy(nodesPerHour.entries(), ([pool, nodes]) => nodes * (pools[pool]?.copper ?? 0)),
    lapSeconds,
    rideSeconds,
    leastPay,
    secondPay: Math.max(0, gain) / (SHORTER * HOUR),
    nodesInSight,
    shareUp: nodesPerHour.map((nodes, pool) => ((nodesInSight[pool] ?? 0) > 0 ? (nodes * lapSeconds) / HOUR / (nodesInSight[pool] ?? 1) : 1)),
    detours,
    estimate,
    estimateShorter,
  };
};

/** Measures a loop with the better of two limits: the one of the loop before it, and what a second was worth there. */
const measureNext = (field: LoopField, tour: Tour, { leastPay, secondPay }: LoopHour): LoopHour => {
  const [same, stricter] = [measureHour(field, tour, leastPay), measureHour(field, tour, secondPay)];
  return stricter.copper > same.copper ? stricter : same;
};

/** Measures a new loop, in the direction that is quicker. */
const measureTour = (field: LoopField, stops: Tour): LoopHour => {
  const tour = chooseDirection(field, stops);
  return measureNext(field, tour, measureHour(field, tour, 0));
};

export { SHORTER, chooseDirection, isWorthwhile, measureNext, measureTour };
export type { LegDetour, LoopHour };
