// The order in which a route visits its stops. The bosses come in the game's own order unless another one is clearly quicker.
import type { Leg, LegTable } from './legs.ts';
import type { Pack } from '../packs/packs.ts';
import { type RoutePlan, getMob } from '../plan.ts';
import type { Spot, Stop, Stops } from './stops.ts';
import { WALK_SPEED } from '../floors/travel.ts';

/** A stop and the spot where the group goes for it. */
interface Visit {
  readonly stop: Stop;
  readonly spot: Spot;
}

/** The visits in order. The last one ends the run. */
type Tour = readonly Visit[];

interface TourPlan {
  readonly tour: Tour;
  /** The bosses that are too far away. */
  readonly skippedIds: readonly number[];
  /** The bosses that no way leads to, or whose gate no way leads to. */
  readonly unreachedIds: readonly number[];
}

/** What a tour is measured with. */
interface TourContext {
  readonly plan: RoutePlan;
  readonly packs: readonly Pack[];
  /** The seconds of the fight with each pack. */
  readonly fights: readonly number[];
  /** The floor behind the entrance. */
  readonly door: number;
  readonly table: LegTable;
}

/** Measures how many seconds a tour takes, or `Infinity` for one that can't be done. */
type MeasureTour = (tour: Tour) => number;

/** Where a stop fits best into a tour. */
interface Insertion {
  readonly seconds: number;
  readonly visit: Visit;
  /** The place in the tour. */
  readonly index: number;
}

/** Another order of two bosses has to save this many seconds. */
const SWAP_SECONDS = 15;
/** An optional stop may take this many seconds, apart from its own fight. */
const DETOUR_SECONDS = 30;
/** A change has to save this many seconds. */
const LEAST_GAIN = 0.01;
/** The most stops that are moved together. */
const MOST_MOVED = 3;

/** Whether everything comes after what has to die first, and nothing is visited twice. */
const isPossible = (plan: RoutePlan, tour: Tour): boolean => {
  for (const [index, { stop, spot }] of tour.entries()) {
    const firstId = stop.bossId === null ? null : getMob(plan, stop.bossId).afterId;
    for (const [otherIndex, other] of tour.entries()) {
      if (otherIndex < index && stop.gate !== null && other.stop.bossId === stop.gatedBossId) return false;
      if (otherIndex <= index) continue;
      if (stop.gate !== null && other.stop.gate === stop.gate && other.spot.pack === spot.pack) return false;
      if (firstId !== null && other.stop.bossId === firstId) return false;
    }
  }
  return true;
};

/** Counts the pairs of bosses that are visited against the game's order. */
const countSwaps = (tour: Tour): number => {
  const orders = tour.flatMap(({ stop }) => stop.order ?? []);
  return orders.reduce((count, order, index) => count + orders.slice(index + 1).filter((later) => later < order).length, 0);
};

/**
 * Creates the function that measures tours. Each pack is fought once, and ground that was walked before counts twice. The
 * function is called very often, so it marks what a tour met in lists that it keeps.
 */
const createTourMeter = ({ plan, fights, door, table: { legs, patchCount } }: TourContext): MeasureTour => {
  const packMarks = new Int32Array(fights.length);
  const patchMarks = new Int32Array(patchCount);
  let turn = 0;
  const addLeg = (before: number, { walkSeconds, packs, patches }: Leg): number => {
    let seconds = before + walkSeconds;
    for (const { id, yards } of patches) if (patchMarks[id] === turn) seconds += yards / WALK_SPEED;
    for (const { id } of patches) patchMarks[id] = turn;
    for (const pack of packs) {
      if (packMarks[pack] === turn) continue;
      packMarks[pack] = turn;
      seconds += fights[pack] ?? 0;
    }
    return seconds;
  };
  return (tour) => {
    if (!isPossible(plan, tour)) return Infinity;
    turn += 1;
    let seconds = 0;
    let here = door;
    for (const { spot } of tour) {
      const leg = legs.get(here)?.get(spot.floor);
      if (!leg) return Infinity;
      seconds = addLeg(seconds, leg);
      here = spot.floor;
    }
    return seconds + countSwaps(tour) * SWAP_SECONDS;
  };
};

const insertVisits = (tour: Tour, index: number, visits: Tour): Tour => [...tour.slice(0, index), ...visits, ...tour.slice(index)];

/** Finds the quickest place for a stop before the last visit, or null when there is none. */
const findInsertion = (tour: Tour, stop: Stop, measure: MeasureTour): Insertion | null => {
  let best: Insertion | null = null;
  for (const spot of stop.spots) {
    for (const index of tour.keys()) {
      const seconds = measure(insertVisits(tour, index, [{ stop, spot }]));
      if (seconds < (best?.seconds ?? Infinity)) best = { seconds, visit: { stop, spot }, index };
    }
  }
  return best;
};

/** Looks for a better tour that goes to another spot for one of its stops. */
const changeSpot = (tour: Tour, isBetter: (tour: Tour) => boolean): Tour | null => {
  for (const [index, { stop }] of tour.entries()) {
    for (const spot of stop.spots) {
      const changed = tour.with(index, { stop, spot });
      if (isBetter(changed)) return changed;
    }
  }
  return null;
};

/** Looks for a better tour that turns a part around, or moves it. The last visit stays the last. */
const movePart = (tour: Tour, isBetter: (tour: Tour) => boolean): Tour | null => {
  for (let length = 1; length < tour.length; length += 1) {
    for (let start = 0; start + length < tour.length; start += 1) {
      const part = tour.slice(start, start + length);
      const others = tour.toSpliced(start, length);
      const turned = insertVisits(others, start, part.toReversed());
      if (length > 1 && isBetter(turned)) return turned;
      if (length > MOST_MOVED) continue;
      for (const index of others.keys()) {
        for (const visits of length > 1 ? [part, part.toReversed()] : [part]) {
          const moved = insertVisits(others, index, visits);
          if (isBetter(moved)) return moved;
        }
      }
    }
  }
  return null;
};

/** Changes a tour until no small change makes it quicker. */
const improveTour = (tour: Tour, measure: MeasureTour): Tour => {
  const seconds = measure(tour) - LEAST_GAIN;
  const isBetter = (other: Tour): boolean => measure(other) < seconds;
  const better = changeSpot(tour, isBetter) ?? movePart(tour, isBetter);
  return better ? improveTour(better, measure) : tour;
};

/** Finds the entry with the lowest value, the first of equal ones. */
const findLowest = <Entry>(entries: readonly Entry[], measure: (entry: Entry) => number): Entry | undefined => {
  const [first, ...others] = entries;
  return first === undefined ? undefined : others.reduce((lowest, entry) => (measure(entry) < measure(lowest) ? entry : lowest), first);
};

/** Creates a tour through all bosses and their gates. It ends with the last boss of the game's order. */
const visitBosses = ({ bosses, gates }: Stops, measure: MeasureTour): Omit<TourPlan, 'skippedIds'> => {
  const [firstBoss, ...otherBosses] = bosses;
  if (!firstBoss) throw new Error('There is no boss to go for.');
  const last = otherBosses.reduce((latest, stop) => ((stop.order ?? -1) > (latest.order ?? -1) ? stop : latest), firstBoss);
  const unreachedIds: number[] = [];
  let tour: Tour = last.spots.slice(0, 1).map((spot) => ({ stop: last, spot }));
  let left = [...bosses, ...gates].filter((stop) => stop !== last);
  while (left.length > 0) {
    const choices = left.map((stop) => ({ stop, insertion: findInsertion(tour, stop, measure) }));
    const next = findLowest(choices, ({ insertion }) => insertion?.seconds ?? Infinity);
    if (!next) break;
    const { stop, insertion } = next;
    left = left.filter((other) => other !== stop);
    if (insertion) tour = insertVisits(tour, insertion.index, [insertion.visit]);
    else unreachedIds.push(stop.bossId ?? stop.gatedBossId ?? 0);
  }
  return { tour: improveTour(tour, measure), unreachedIds };
};

/** Lists the packs that a tour meets. */
const listMetPacks = ({ door, table: { legs } }: TourContext, tour: Tour): ReadonlySet<number> =>
  new Set(tour.flatMap(({ spot }, index) => legs.get(tour[index - 1]?.spot.floor ?? door)?.get(spot.floor)?.packs ?? []));

/** Adds the optional stops that are close, the closest first. */
const addOptions = (context: TourContext, start: Tour, options: readonly Stop[], measure: MeasureTour): Omit<TourPlan, 'unreachedIds'> => {
  const { packs, fights } = context;
  let tour = start;
  let left = options;
  while (left.length > 0) {
    const seconds = measure(tour);
    const met = listMetPacks(context, tour);
    const choices = left.flatMap((stop) => {
      const insertion = findInsertion(tour, stop, measure);
      if (!insertion) return [];
      const { pack } = insertion.visit.spot;
      const ownFight = pack === null || met.has(pack) || packs[pack]?.isScripted ? 0 : (fights[pack] ?? 0);
      return [{ insertion, extra: insertion.seconds - seconds - ownFight }];
    });
    const next = findLowest(choices, ({ extra }) => extra);
    if (!next || next.extra > DETOUR_SECONDS) break;
    tour = insertVisits(tour, next.insertion.index, [next.insertion.visit]);
    left = left.filter((stop) => stop !== next.insertion.visit.stop);
  }
  return { tour: improveTour(tour, measure), skippedIds: left.flatMap(({ bossId }) => bossId ?? []) };
};

const planTour = (context: TourContext, stops: Stops): TourPlan => {
  const measure = createTourMeter(context);
  const { tour, unreachedIds } = visitBosses(stops, measure);
  return { ...addOptions(context, tour, stops.options, measure), unreachedIds };
};

export { createTourMeter, improveTour, planTour };
export type { Tour, TourContext, TourPlan, Visit };
