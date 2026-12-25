// Puts the stops of a loop into a good order.
import type { Tour } from './loop-field.ts';

/** Measures the seconds between two stops. */
type MeasureBetween = (first: number, second: number) => number;

type ListClosest = (stop: number) => readonly number[];

/** A place for some stops in a row, and what moving them there saves. */
interface Move {
  readonly savedSeconds: number;
  /** The stop to put them behind. */
  readonly after: number;
  readonly isReversed: boolean;
}

const LEAST_GAIN = 1e-6;
/** Nothing is tried more often than this. */
const MOST_ROUNDS = 50;
const MOST_IMPROVEMENTS = 20;
/** A loop with more stops than this is only untangled between stops that are close to each other. It finds nearly all of it. */
const LONG_TOUR = 250;
/** A loop with fewer stops has nothing to untangle. */
const FEWEST_STOPS = 5;
/** The most stops in a row that are moved together. */
const MOST_MOVED = 3;

/** Repeats a change for as long as it finds something. */
const repeat = (change: () => boolean): void => {
  for (let round = 0; round < MOST_ROUNDS && change(); round += 1);
};

/** Creates a loop that always goes on to the closest stop that is left. */
const createNearestTour = (stops: readonly number[], measureBetween: MeasureBetween): Tour => {
  const [start = 0, ...others] = stops;
  const left = new Set(others);
  const tour = [start];
  let last = start;
  while (left.size > 0) {
    let [next, least] = [-1, Infinity];
    for (const stop of left) {
      const seconds = measureBetween(last, stop);
      if (seconds < least) [next, least] = [stop, seconds];
    }
    tour.push(next);
    left.delete(next);
    last = next;
  }
  return tour;
};

/** Turns the stops from one place to another one around. The last place may come before the first. */
const reverseStops = (tour: number[], first: number, last: number): void => {
  let [left, right] = [first, last];
  for (let count = ((last - first + tour.length) % tour.length) + 1; count > 1; count -= 2) {
    [tour[left], tour[right]] = [tour[right] ?? 0, tour[left] ?? 0];
    left = (left + 1) % tour.length;
    right = (right - 1 + tour.length) % tour.length;
  }
};

/** Creates a function that tells whether two ways of a loop are shorter when their ends are joined the other way around. */
const createCrossCheck = (measureBetween: MeasureBetween) => (first: number, second: number, third: number, fourth: number): boolean =>
  measureBetween(first, third) + measureBetween(second, fourth) < measureBetween(first, second) + measureBetween(third, fourth) - LEAST_GAIN;

const untangleAll = (stops: Tour, measureBetween: MeasureBetween): Tour => {
  const tour = [...stops];
  const isShorter = createCrossCheck(measureBetween);
  const getStop = (index: number): number => tour[index % tour.length] ?? 0;
  repeat(() => {
    let isChanged = false;
    for (let first = 0; first < tour.length - 2; first += 1) {
      for (let last = first + 2; last < tour.length - (first === 0 ? 1 : 0); last += 1) {
        if (!isShorter(getStop(first), getStop(first + 1), getStop(last), getStop(last + 1))) continue;
        reverseStops(tour, first + 1, last);
        isChanged = true;
      }
    }
    return isChanged;
  });
  return tour;
};

const untangleClosest = (stops: Tour, measureBetween: MeasureBetween, listClosest: ListClosest): Tour => {
  const tour = [...stops];
  const isShorter = createCrossCheck(measureBetween);
  const places = new Map(tour.map((stop, index) => [stop, index]));
  const getStop = (index: number): number => tour[index % tour.length] ?? 0;
  const untangle = (first: number): boolean => {
    const [stop, next] = [getStop(first), getStop(first + 1)];
    for (const other of listClosest(stop)) {
      const last = places.get(other);
      if (last === undefined || other === next || getStop(last + 1) === stop) continue;
      if (!isShorter(stop, next, other, getStop(last + 1))) continue;
      reverseStops(tour, (first + 1) % tour.length, last);
      for (const [index, moved] of tour.entries()) places.set(moved, index);
      return true;
    }
    return false;
  };
  repeat(() => {
    let isChanged = false;
    for (let first = 0; first < tour.length; first += 1) isChanged = untangle(first) || isChanged;
    return isChanged;
  });
  return tour;
};

/** Untangles a loop: turns stretches around for as long as that makes it shorter (2-opt). */
const untangleTour = (tour: Tour, measureBetween: MeasureBetween, listClosest: ListClosest | null): Tour => {
  if (tour.length < FEWEST_STOPS) return tour;
  return listClosest && tour.length > LONG_TOUR ? untangleClosest(tour, measureBetween, listClosest) : untangleAll(tour, measureBetween);
};

/** Finds the best other place for the stops from one place of a loop on. */
const findMove = (tour: Tour, start: number, count: number, measureBetween: MeasureBetween): Move | null => {
  const getStop = (index: number): number => tour[(index + tour.length) % tour.length] ?? 0;
  const [before, first, last, next] = [getStop(start - 1), getStop(start), getStop(start + count - 1), getStop(start + count)];
  const removed = measureBetween(before, first) + measureBetween(last, next) - measureBetween(before, next);
  let [best, least]: [Move | null, number] = [null, LEAST_GAIN];
  for (let index = 0; index < tour.length; index += 1) {
    const offset = (index - start + tour.length) % tour.length;
    if (offset < count || offset === tour.length - 1) continue;
    const [left, right] = [getStop(index), getStop(index + 1)];
    const straight = removed - (measureBetween(left, first) + measureBetween(last, right) - measureBetween(left, right));
    const turned = removed - (measureBetween(left, last) + measureBetween(first, right) - measureBetween(left, right));
    for (const [savedSeconds, isReversed] of [[straight, false], [turned, true]] as const) {
      if (savedSeconds <= least) continue;
      best = { savedSeconds, after: left, isReversed };
      least = savedSeconds + LEAST_GAIN;
    }
  }
  return best;
};

/** Moves up to three stops in a row to wherever they fit best, for as long as that makes the loop shorter (Or-opt). */
const moveStops = (stops: Tour, measureBetween: MeasureBetween): Tour => {
  let tour = stops;
  const move = (start: number, count: number): boolean => {
    const found = findMove(tour, start, count, measureBetween);
    if (!found) return false;
    const { length } = tour;
    const moved = tour.map((_, index) => tour[(start + index) % length] ?? 0).slice(0, count);
    const run = found.isReversed ? moved.toReversed() : moved;
    tour = tour.filter((_, index) => (index - start + length) % length >= count).flatMap((stop) => (stop === found.after ? [stop, ...run] : [stop]));
    return true;
  };
  repeat(() => {
    let isChanged = false;
    for (let count = 1; count <= MOST_MOVED && tour.length > count + 2; count += 1) {
      for (let start = 0; start < tour.length; start += 1) isChanged = move(start, count) || isChanged;
    }
    return isChanged;
  });
  return tour;
};

const measureTourSeconds = (tour: Tour, measureBetween: MeasureBetween): number =>
  tour.reduce((total, stop, index) => total + measureBetween(stop, tour[(index + 1) % tour.length] ?? stop), 0);

/** Untangles a loop and moves its stops in turn, until neither helps. */
const shortenTour = (tour: Tour, measureBetween: MeasureBetween): Tour => {
  let [shortest, seconds] = [tour, measureTourSeconds(tour, measureBetween)];
  for (let round = 0; round < MOST_IMPROVEMENTS; round += 1) {
    shortest = moveStops(untangleTour(shortest, measureBetween, null), measureBetween);
    const shorter = measureTourSeconds(shortest, measureBetween);
    if (shorter >= seconds - LEAST_GAIN) break;
    seconds = shorter;
  }
  return shortest;
};

export { createNearestTour, shortenTour, untangleTour };
