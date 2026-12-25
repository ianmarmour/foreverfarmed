// Finds the closed loop through a zone that earns the most in an hour.
//
// A loop is a line past the zone's clusters, ridden over and over. The gatherer rides to a node only when the minimap shows
// it, and leaves one that earns less than its time is worth. The search starts from a few loops of different sizes, and
// changes the best of them stop by stop.
import { sumBy } from '../../../domain/statistics.ts';
import type { LoopPath, LoopPool, LoopSummary } from '../../../schema/loop.ts';
import { FEWEST_STOPS, listFirstTours } from './first-tours.ts';
import type { LoopSettings, ZoneFacts } from '../gather-sites.ts';
import { improveTour } from './loop-changes.ts';
import { type LoopField, type Tour, type WayMemory, createLoopField } from './loop-field.ts';
import { type LoopHour, chooseDirection, isWorthwhile, measureNext, measureTour } from './loop-hour.ts';
import { createNearestTour, shortenTour, untangleTour } from './tour-order.ts';

/** What is known from other settings. */
interface LoopHints {
  /** Loops to start from as well, as indexes in the zone's `sites`. A setting never gets a worse loop than one it could ride. */
  readonly tours: readonly Tour[];
  readonly memory: WayMemory;
}

interface FoundLoop {
  /** The stops, as indexes in the zone's `sites`. */
  readonly tour: Tour;
  readonly summary: LoopSummary;
  readonly path: LoopPath;
}

/** What the gatherer rides to on a loop. */
interface PickedNodes {
  /** For each pool, the nodes that are up on average while it is full, with the health of the mobs and the seconds of the detours to them. */
  readonly totals: readonly { readonly nodes: number; readonly mobHealth: number; readonly detourSeconds: number }[];
  /** Seconds spent on nodes on each leg. */
  readonly gatherSeconds: readonly number[];
  readonly sitesInSight: readonly number[];
}

/** How many times a loop is changed: at first, for the best ones, and at the very end. */
const [FIRST_ROUNDS, ROUNDS, LAST_ROUNDS] = [5, 200, 50];
/** The best few of the first loops are worked on. */
const KEPT_LOOPS = 3;
/** After this many changes the stops are put into a better order. */
const ORDER_ROUNDS = 6;

/** Changes a loop again and again while that earns more. */
const improveLoop = (field: LoopField, start: LoopHour, rounds: number): LoopHour => {
  const { measureBetween, listClosest } = field;
  let best = start;
  for (let round = 1; round <= rounds; round += 1) {
    const changed = improveTour(field, best);
    if (!changed) break;
    const tour = chooseDirection(field, changed);
    let next = measureNext(field, tour, best);
    if (round % ORDER_ROUNDS === 0) {
      const ordered = measureNext(field, chooseDirection(field, untangleTour(tour, measureBetween, listClosest)), best);
      if (ordered.copper > next.copper) next = ordered;
    }
    if (next.copper <= best.copper) break;
    best = next;
  }
  return best;
};

/** Lists the loops of other settings that these settings can ride. */
const listHintedTours = ({ sites, connected }: LoopField, tours: readonly Tour[]): readonly Tour[] => {
  const known = new Map(connected.map((site) => [sites[site]?.index ?? -1, site]));
  return tours.map((tour) => tour.flatMap((index) => known.get(index) ?? [])).filter((tour) => tour.length >= FEWEST_STOPS);
};

const searchLoop = (field: LoopField, hints: LoopHints): LoopHour => {
  const { connected, measureBetween, listClosest } = field;
  const startFrom = (tour: Tour): LoopHour => measureTour(field, untangleTour(tour, measureBetween, listClosest));
  const hinted = listHintedTours(field, hints.tours).map(startFrom);
  const first = listFirstTours(field).map((stops) => improveLoop(field, startFrom(createNearestTour(stops, measureBetween)), FIRST_ROUNDS));
  /** A zone with a handful of sites has no loop of three stops. */
  const started = first.length > 0 ? first : [startFrom(createNearestTour(connected, measureBetween))];
  const chosen = [...hinted, ...started.toSorted((one, other) => other.copper - one.copper).slice(0, KEPT_LOOPS)];
  const best = chosen.map((loop) => improveLoop(field, loop, ROUNDS)).reduce((most, loop) => (loop.copper > most.copper ? loop : most));
  const shortened = improveLoop(field, measureNext(field, chooseDirection(field, shortenTour(best.tour, measureBetween)), best), LAST_ROUNDS);
  return shortened.copper > best.copper ? shortened : best;
};

/** Adds up the nodes that the gatherer rides to, for each pool and for each leg. */
const countPicked = ({ pools, sites }: LoopField, { tour, leastPay, shareUp, detours }: LoopHour): PickedNodes => {
  const totals = pools.map(() => ({ nodes: 0, mobHealth: 0, detourSeconds: 0 }));
  const gatherSeconds = tour.map(() => 0);
  const sitesInSight: number[] = [];
  for (const [index, [detour]] of detours) {
    const site = sites[index];
    if (!site || !detour) continue;
    const nodes = site.nodes.filter(({ pool, seconds }) => isWorthwhile(pools[pool], seconds + detour.seconds, leastPay));
    if (nodes.length > 0) sitesInSight.push(site.index);
    for (const { pool, chance, seconds } of nodes) {
      const total = totals[pool];
      if (!total) continue;
      total.nodes += chance;
      total.mobHealth += chance * site.mobHealth;
      total.detourSeconds += chance * detour.seconds;
      gatherSeconds[detour.leg] = (gatherSeconds[detour.leg] ?? 0) + chance * (shareUp[pool] ?? 0) * (seconds + detour.seconds);
    }
  }
  return { totals, gatherSeconds, sitesInSight: sitesInSight.sort((first, second) => first - second) };
};

/** Finds the highest skill that a node at some sites needs. */
const findHighestSkill = ({ zone, types }: ZoneFacts, { profession }: LoopSettings, siteIndexes: readonly number[]): number => {
  const nodeTypes = siteIndexes.flatMap((index) => zone.sites[index]?.nodeIds ?? []).map((nodeId) => types.get(nodeId));
  return Math.max(...nodeTypes.map((type) => (type?.profession === profession ? type.skill : 0)));
};

/** Rounds as the numbers in the files always were. `roundTo` puts some halves on the other side. */
const cutDecimals = (value: number, decimals: number): number => Number(value.toFixed(decimals));

/** Describes a loop for the site, with its line. */
const describeLoop = (field: LoopField, hour: LoopHour): Omit<FoundLoop, 'summary'> & { readonly summary: Omit<LoopSummary, 'skill'> } => {
  const { totals, gatherSeconds, sitesInSight } = countPicked(field, hour);
  const legs = hour.tour.map((from, leg) => ({ from, to: hour.tour[(leg + 1) % hour.tour.length] ?? from }));
  const mobHealth = sumBy(legs.flatMap(({ from, to }) => field.listSteps(from, to)), (step) => step.mobHealth);
  const pools = field.pools.flatMap(({ nodeId, nodesUp }, index): readonly LoopPool[] => {
    const { nodes, ...total } = totals[index] ?? { nodes: 0, mobHealth: 0, detourSeconds: 0 };
    if (nodes === 0) return [];
    const shareInSight = cutDecimals(Math.min(1, nodes / nodesUp), 3);
    return [{ nodeId, nodesUp: cutDecimals(nodesUp, 2), shareInSight, mobHealth: Math.round(total.mobHealth / nodes), detourSeconds: cutDecimals(total.detourSeconds / nodes, 1) }];
  });
  const stops = legs.map(({ from, to }, leg) => ({
    site: field.sites[from]?.index ?? 0,
    gatherSeconds: cutDecimals(gatherSeconds[leg] ?? 0, 1),
    rideSeconds: cutDecimals(field.measureWay(from, to), 1),
    line: field.createLine(from, to),
  }));
  return {
    tour: stops.map(({ site }) => site),
    summary: { rideSeconds: Math.round(hour.rideSeconds), sitesInSight: sitesInSight.length, mobHealth: Math.round(mobHealth), pools },
    path: { sitesInSight, stops },
  };
};

/** Finds the best loop for some settings, or null when nothing can be gathered or nothing earns anything. */
const findLoop = (facts: ZoneFacts, settings: LoopSettings, hints: LoopHints): FoundLoop | null => {
  const field = createLoopField(facts, settings, hints.memory);
  if (!field) return null;
  const hour = searchLoop(field, hints);
  if (!Number.isFinite(hour.rideSeconds) || hour.copper <= 0) return null;
  const { summary, path, tour } = describeLoop(field, hour);
  return { tour, path, summary: { ...summary, skill: findHighestSkill(facts, settings, path.sitesInSight) } };
};

export { findLoop };
export type { FoundLoop, LoopHints };
