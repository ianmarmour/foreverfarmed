// Finds the one change to a loop that helps the most: stops left out, one put in, or one moved. There are thousands of them
// for a long loop, so each is only estimated, from the sites that come into sight or go out of it.
import type { LoopField, Tour } from './loop-field.ts';
import { type LoopHour, SHORTER, isWorthwhile } from './loop-hour.ts';

/** Some legs in a row, and the stops that take the place of those between them. */
interface Change {
  /** The place in the tour of the first leg that is replaced. */
  readonly first: number;
  readonly legCount: number;
  readonly stops: readonly number[];
}

/** The sites whose shortest detour may be another one after a change. */
interface TouchedSites {
  readonly start: () => void;
  readonly touch: (site: number, seconds: number) => void;
  readonly list: readonly number[];
  /** The shortest detour from the new legs. */
  readonly seconds: Float64Array;
}

/** Sums up what a change does to the seconds of a lap and to each pool. */
interface Tally {
  readonly start: () => void;
  readonly addSeconds: (seconds: number) => void;
  /** Adds a site with a detour, or takes it away. */
  readonly addSite: (site: number, detour: number, sign: 1 | -1) => void;
  /** Estimates what an hour earns with everything that was added. */
  readonly estimate: () => number;
}

/** How many stops in a row are left out together, such as those in a side valley. */
const REMOVED_COUNTS = [1, 2, 3, 5, 8, 13, 21, 34];
/** Longer runs of stops are tried at every other half of their length. */
const LONG_RUN = 3;
/** A loop has at least three stops. */
const FEWEST_STOPS = 3;
/** A change has to earn this much more. */
const LEAST_GAIN = 1e-6;
/** The estimate knows laps of two lengths. It goes on in a straight line for at most this many times their difference. */
const MOST_STRETCH = 3;

const createTouchedSites = (siteCount: number): TouchedSites => {
  const seconds = new Float64Array(siteCount);
  const rounds = new Int32Array(siteCount);
  const list: number[] = [];
  let round = 0;
  return {
    start: () => {
      round += 1;
      list.length = 0;
    },
    touch: (site, detour) => {
      if (rounds[site] === round) {
        if (detour < (seconds[site] ?? 0)) seconds[site] = detour;
        return;
      }
      rounds[site] = round;
      seconds[site] = detour;
      list.push(site);
    },
    list,
    seconds,
  };
};

const createTally = ({ pools, sites }: LoopField, { nodesInSight, shareUp, leastPay, lapSeconds, estimate, estimateShorter }: LoopHour): Tally => {
  const changes = new Float64Array(pools.length);
  const isChanged = new Uint8Array(pools.length);
  const changedPools: number[] = [];
  const total = (measure: typeof estimate): number => nodesInSight.reduce((sum, nodes, pool) => sum + measure(pool, nodes), 0);
  const [now, nowShorter] = [total(estimate), total(estimateShorter)];
  let savedSeconds = 0;
  return {
    start: () => {
      savedSeconds = 0;
    },
    addSeconds: (seconds) => {
      savedSeconds -= seconds;
    },
    addSite: (site, detour, sign) => {
      for (const { pool, chance, seconds } of sites[site]?.nodes ?? []) {
        if (!isWorthwhile(pools[pool], seconds + detour, leastPay)) continue;
        changes[pool] = (changes[pool] ?? 0) + sign * chance;
        savedSeconds -= sign * chance * (shareUp[pool] ?? 0) * (seconds + detour);
        if (isChanged[pool] === 0) changedPools.push(pool);
        isChanged[pool] = 1;
      }
    },
    estimate: () => {
      let [copper, shorterCopper] = [now, nowShorter];
      for (const pool of changedPools) {
        const before = nodesInSight[pool] ?? 0;
        const after = before + (changes[pool] ?? 0);
        copper += estimate(pool, after) - estimate(pool, before);
        shorterCopper += estimateShorter(pool, after) - estimateShorter(pool, before);
        changes[pool] = 0;
        isChanged[pool] = 0;
      }
      changedPools.length = 0;
      return copper + (shorterCopper - copper) * Math.max(-MOST_STRETCH, Math.min(MOST_STRETCH, savedSeconds / (SHORTER * lapSeconds)));
    },
  };
};

/** Creates a function that estimates what an hour earns after a change. */
const createEstimator = (field: LoopField, hour: LoopHour): ((change: Change) => number) => {
  const { tour, detours } = hour;
  const { measureWay, listSeen } = field;
  const touched = createTouchedSites(field.sites.length);
  const tally = createTally(field, hour);
  const legs = tour.map((stop, index) => {
    const next = tour[(index + 1) % tour.length] ?? stop;
    return { seconds: measureWay(stop, next), seen: listSeen(stop, next) };
  });
  const addLeg = (from: number, to: number): void => {
    tally.addSeconds(measureWay(from, to));
    for (const { site, seconds } of listSeen(from, to)) touched.touch(site, seconds);
  };
  /** Finds the shortest detour to a site from the new legs and those that stay. */
  const findDetour = (site: number, { first, legCount }: Change): number => {
    const added = touched.seconds[site] ?? Infinity;
    for (const { seconds, leg } of detours.get(site) ?? []) {
      if (seconds >= added) break;
      if ((leg - first + tour.length) % tour.length >= legCount) return seconds;
    }
    return added;
  };
  return (change) => {
    const { first, legCount, stops } = change;
    touched.start();
    tally.start();
    let from = tour[first] ?? 0;
    for (const stop of stops) {
      addLeg(from, stop);
      from = stop;
    }
    addLeg(from, tour[(first + legCount) % tour.length] ?? 0);
    for (let index = 0; index < legCount; index += 1) {
      const leg = legs[(first + index) % tour.length];
      if (!leg) continue;
      tally.addSeconds(-leg.seconds);
      for (const { site } of leg.seen) touched.touch(site, Infinity);
    }
    for (const site of touched.list) {
      const before = detours.get(site)?.[0]?.seconds ?? Infinity;
      const after = findDetour(site, change);
      if (after === before) continue;
      if (before < Infinity) tally.addSite(site, before, -1);
      if (after < Infinity) tally.addSite(site, after, 1);
    }
    return tally.estimate();
  };
};

/** Lists the changes that leave out stops. */
const listRemovals = (tour: Tour): readonly Change[] =>
  REMOVED_COUNTS.filter((count) => count <= tour.length - FEWEST_STOPS).flatMap((count) => {
    const step = count > LONG_RUN ? count >> 1 : 1;
    const removals: Change[] = [];
    for (let index = 0; index < tour.length; index += step) removals.push({ first: (index - 1 + tour.length) % tour.length, legCount: count + 1, stops: [] });
    return removals;
  });

/** Lists the changes that put in a stop close to others, or that move one to a stop close to it. */
const listAdditions = ({ listClosest }: LoopField, tour: Tour): readonly Change[] => {
  const used = new Set(tour);
  return tour.flatMap((stop, first) => {
    const closest = listClosest(tour[(first + 1) % tour.length] ?? stop);
    const added = [...new Set([...listClosest(stop), ...closest])].filter((site) => !used.has(site));
    const moved = closest.filter((site) => !used.has(site));
    return [...added.map((site) => ({ first, legCount: 1, stops: [site] })), ...moved.map((site) => ({ first, legCount: 2, stops: [site] }))];
  });
};

const applyChange = (tour: Tour, { first, legCount, stops }: Change): Tour =>
  tour.flatMap((stop, index) => {
    const leg = (index - first + tour.length) % tour.length;
    if (leg === 0) return legCount === 1 ? [stop, ...stops] : [stop];
    if (leg >= legCount) return [stop];
    return leg === 1 ? stops : [];
  });

/** Changes a loop in the way that seems to help the most, or returns null when nothing does. */
const improveTour = (field: LoopField, hour: LoopHour): Tour | null => {
  const { tour, nodesInSight, estimate } = hour;
  const estimateChange = createEstimator(field, hour);
  const least = nodesInSight.reduce((total, nodes, pool) => total + estimate(pool, nodes), 0) * (1 + LEAST_GAIN);
  const findBest = (changes: readonly Change[]): Change | null => {
    let [best, most]: [Change | null, number] = [null, least];
    for (const change of changes) {
      const copper = estimateChange(change);
      if (copper > most) [best, most] = [change, copper];
    }
    return best;
  };
  const change = findBest(listRemovals(tour)) ?? findBest(listAdditions(field, tour));
  return change && applyChange(tour, change);
};

export { applyChange, improveTour, listAdditions, listRemovals };
export type { Change };
