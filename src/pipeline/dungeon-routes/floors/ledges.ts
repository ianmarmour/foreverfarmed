// Changes where a group can go: doors that the game keeps closed, and jumps that everyone makes.
import type { Place } from '../../dungeons/places/spawn-file.ts';
import { DROP_COUNT, type FloorGrid } from './floor-grid.ts';
import { findFloor, findPlace, findReachable, findSquare, visitSquares } from './floor-search.ts';

/** Ground that stays closed. */
interface ClosedDoor {
  readonly place: Place;
  /** How many yards around the place are closed. */
  readonly yards: number;
}

/** A long jump that everyone makes. */
interface Jump {
  readonly from: Place;
  readonly to: Place;
}

/** A place to jump from: where its drop goes in the grid, the floor below, and the yards of the jump. */
interface Ledge {
  readonly slot: number;
  readonly landing: number;
  readonly yards: number;
}

/** Yards up or down from a closed door that are closed too. */
const DOOR_HEIGHT = 6;
/** Yards from the ends of a known jump to the floors there. */
const JUMP_REACH = 6;
/** The most yards across, and the most yards up, that anyone jumps. */
const LONGEST_JUMP = 5;
const HIGHEST_JUMP = 1.6;
/** The most yards down to a boss that no walk leads to. */
const DEEPEST_JUMP = 22;
/** The most yards down on the way back out, such as a long fall that ends in water. */
const DEEPEST_FALL = 60;
/** Jumps this many yards longer than the shortest one are as good. */
const SIMILAR = 0.5;

/** Closes a door: nothing leads onto the floors around it any more. */
const closeDoor = (grid: FloorGrid, { place, yards }: ClosedDoor): void => {
  const isClosed = (floor: number): boolean => {
    const { x, y, z } = findPlace(grid, floor);
    return Math.hypot(x - place.x, y - place.y) <= yards && Math.abs(z - place.z) < DOOR_HEIGHT;
  };
  const closed = Uint8Array.from(grid.squares.keys(), (floor) => Number(isClosed(floor)));
  for (const links of [grid.neighbors, grid.drops]) {
    for (const [index, floor] of links.entries()) if (floor >= 0 && closed[floor] === 1) links[index] = -1;
  }
};

/** Finds where a floor has room for another drop, or null when it has four. */
const findFreeSlot = ({ drops }: FloorGrid, floor: number): number | null => {
  const free = drops.subarray(floor * DROP_COUNT, (floor + 1) * DROP_COUNT).findIndex((drop) => drop < 0);
  return free < 0 ? null : floor * DROP_COUNT + free;
};

const addJump = (grid: FloorGrid, { from, to }: Jump): void => {
  const [start, landing] = [findFloor(grid, from, JUMP_REACH), findFloor(grid, to, JUMP_REACH)];
  if (start !== null && landing !== null) grid.drops[findFreeSlot(grid, start) ?? start * DROP_COUNT] = landing;
};

/** The floors on both sides of a jump, and how many yards down it may go. */
interface Gap {
  readonly from: Uint8Array;
  readonly to: Uint8Array;
  readonly deepest: number;
}

/** Finds the shortest jump from an edge across a gap, or null when there is none. */
const findLedge = (grid: FloorGrid, floor: number, { from, to, deepest }: Gap): Ledge | null => {
  const { firstFloors, heights } = grid;
  const slot = findFreeSlot(grid, floor);
  if (slot === null) return null;
  let landing = -1;
  let least = Infinity;
  visitSquares(grid, findSquare(grid, floor), LONGEST_JUMP, (square, yards) => {
    for (let other = firstFloors[square] ?? 0; other < (firstFloors[square + 1] ?? 0); other += 1) {
      const fall = (heights[floor] ?? 0) - (heights[other] ?? 0);
      const length = yards + Math.abs(fall);
      if (to[other] !== 1 || from[other] === 1 || fall < -HIGHEST_JUMP || fall > deepest || length >= least) continue;
      least = length;
      landing = other;
    }
  });
  return landing < 0 ? null : { slot, landing, yards: least };
};

/** Adds the shortest jumps across a gap, and returns whether there are any. */
const crossGap = (grid: FloorGrid, gap: Gap): boolean => {
  const ledges: Ledge[] = [];
  let shortest = Infinity;
  for (const [floor, isInside] of gap.from.entries()) {
    if (isInside !== 1 || (grid.edgeSteps[floor] ?? 0) > 1) continue;
    const ledge = findLedge(grid, floor, gap);
    if (!ledge || ledge.yards > shortest + SIMILAR) continue;
    shortest = Math.min(shortest, ledge.yards);
    ledges.push(ledge);
  }
  for (const { slot, landing, yards } of ledges) if (yards <= shortest + SIMILAR) grid.drops[slot] = landing;
  return ledges.length > 0;
};

/**
 * Adds jumps to a floor that no walk leads to, and back out again when there is no other way. Returns whether the floor can be
 * reached now.
 */
const addJumpsTo = (grid: FloorGrid, door: number, floor: number): boolean => {
  const inside = findReachable(grid, door);
  if (inside[floor] !== 1 && !crossGap(grid, { from: inside, to: findReachable(grid, floor), deepest: DEEPEST_JUMP })) return false;
  const beyond = findReachable(grid, floor);
  if (beyond[door] !== 1) crossGap(grid, { from: beyond, to: findReachable(grid, door), deepest: DEEPEST_FALL });
  return true;
};

export { addJump, addJumpsTo, closeDoor };
export type { ClosedDoor, Jump };
