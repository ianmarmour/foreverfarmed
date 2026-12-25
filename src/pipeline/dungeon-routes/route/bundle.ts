// Draws one line where a way comes back the way it went.
import type { Place } from '../../dungeons/places/spawn-file.ts';
import { countTo } from '../../requests/batch.ts';
import type { FloorGrid } from '../floors/floor-grid.ts';
import { listStraight } from '../floors/passage.ts';

/** A place on another stretch of the way, beside a place of the line. */
interface Neighbor {
  readonly index: number;
  readonly distance: number;
}

/** Stretches that run along each other within this many yards are drawn together. */
const BUNDLE_YARDS = 10;
const BUNDLE_HEIGHT = 3;
/** Places are on another stretch when this many yards of the way are between them. */
const STRETCH_YARDS = 1.5 * BUNDLE_YARDS;
/** Yards of the way without a neighbor after which another stretch begins. */
const STRETCH_GAP = 2;
const ROUNDS = 24;
/** How many places before and after a place are evened out: first how far they move, and then the line, twice. */
const EASED_MOVES = 8;
const EASED_PLACES = [6, 4];

/** The yards walked to each place of a line. */
const measureWalked = (line: readonly Place[]): readonly number[] => {
  let yards = 0;
  return line.map((place, index) => {
    const previous = line[index - 1];
    if (previous) yards += Math.hypot(place.x - previous.x, place.y - previous.y);
    return yards;
  });
};

/** Keeps the closest place of each stretch. The neighbors have to be in the order of the way. */
const pickClosest = (neighbors: readonly Neighbor[], walked: readonly number[]): readonly Neighbor[] => {
  const closest: Neighbor[] = [];
  for (const [index, neighbor] of neighbors.entries()) {
    const [last, previous] = [closest.at(-1), neighbors[index - 1]];
    if (!last || !previous || (walked[neighbor.index] ?? 0) - (walked[previous.index] ?? 0) > STRETCH_GAP) closest.push(neighbor);
    else if (neighbor.distance < last.distance) closest[closest.length - 1] = neighbor;
  }
  return closest;
};

/** Finds the places on other stretches beside each place of a line, one for each stretch. */
const findNeighbors = (grid: FloorGrid, way: readonly number[], line: readonly Place[]): readonly (readonly number[])[] => {
  const walked = measureWalked(line);
  const createKey = (x: number, y: number): string => `${Math.floor(x / BUNDLE_YARDS)},${Math.floor(y / BUNDLE_YARDS)}`;
  const byArea = Map.groupBy(line.keys(), (index) => createKey(line[index]?.x ?? 0, line[index]?.y ?? 0));
  const sides = [-BUNDLE_YARDS, 0, BUNDLE_YARDS];
  return line.map((place, index) => {
    const close = sides.flatMap((north) => sides.flatMap((west) => byArea.get(createKey(place.x + north, place.y + west)) ?? []));
    const neighbors = close.flatMap((other): readonly Neighbor[] => {
      const { x, y, z } = line[other] ?? place;
      const distance = Math.hypot(x - place.x, y - place.y);
      const isBeside = distance < BUNDLE_YARDS && Math.abs(z - place.z) < BUNDLE_HEIGHT && Math.abs((walked[index] ?? 0) - (walked[other] ?? 0)) > STRETCH_YARDS;
      return isBeside ? [{ index: other, distance }] : [];
    });
    const closest = pickClosest(neighbors.toSorted((first, second) => first.index - second.index), walked);
    return closest.map((neighbor) => neighbor.index).filter((other) => listStraight(grid, way[index] ?? 0, way[other] ?? 0));
  });
};

/** Finds the middle between a place and some others. */
const findMiddle = (place: Place, others: readonly Place[]): Place => {
  const measure = (pick: (from: Place) => number): number => (pick(place) + others.reduce((total, other) => total + pick(other), 0)) / (others.length + 1);
  return { x: measure(({ x }) => x), y: measure(({ y }) => y), z: measure(({ z }) => z) };
};

/** Finds the average of a place and up to `reach` places on both sides. */
const findAverage = (line: readonly Place[], index: number, reach: number): Place => {
  const span = Math.min(reach, index, line.length - 1 - index);
  const count = 2 * span + 1;
  let [x, y, z] = [0, 0, 0];
  for (let other = index - span; other <= index + span; other += 1) {
    x += (line[other]?.x ?? 0) / count;
    y += (line[other]?.y ?? 0) / count;
    z += (line[other]?.z ?? 0) / count;
  }
  return { x, y, z };
};

/**
 * Moves the stretches of a line that run along each other to the middle between them. A stop only moves along with the
 * places around it, and the ends of the line stay where they are.
 */
const bundleLine = (grid: FloorGrid, way: readonly number[], line: readonly Place[], stops: ReadonlySet<number>): readonly Place[] => {
  const neighbors = findNeighbors(grid, way, line);
  let moved = line;
  for (const _ of countTo(ROUNDS)) {
    const before = moved;
    moved = before.map((place, index) => {
      const others = neighbors[index] ?? [];
      return others.length === 0 || stops.has(index) ? place : findMiddle(place, others.map((other) => before[other] ?? place));
    });
  }
  const moves = line.map((place, index) => {
    const { x, y, z } = moved[index] ?? place;
    return { x: x - place.x, y: y - place.y, z: z - place.z };
  });
  const eased = line.map((place, index) => {
    const { x, y, z } = findAverage(moves, index, EASED_MOVES);
    return { x: place.x + x, y: place.y + y, z: place.z + z };
  });
  return EASED_PLACES.reduce<readonly Place[]>((places, reach) => places.map((place, index) => (stops.has(index) ? place : findAverage(places, index, reach))), eased);
};

export { bundleLine, measureWalked };
