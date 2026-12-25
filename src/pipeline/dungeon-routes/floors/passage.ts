// Lays a leg of the way down the middle of its passage, without the corners of the grid.
import type { Place } from '../../dungeons/places/spawn-file.ts';
import { countTo } from '../../requests/batch.ts';
import { DIRECTIONS, type FloorGrid, NEIGHBOR_COUNT } from './floor-grid.ts';
import { findFloor, findPlace, findSquare } from './floor-search.ts';
import { SQUARE } from './surfaces.ts';

/** What walking costs apart from the yards. */
interface Toll {
  /** How many times longer than it is a yard on a floor counts, apart from the yard itself. */
  readonly findShare: (floor: number) => number;
  /** The yards that a step from one floor to the next adds. */
  readonly findExtra: (from: number, to: number) => number;
}

/** A straight line over the floors. */
interface Shortcut {
  readonly floors: readonly number[];
  readonly cost: number;
}

/** Yards from a wall that still make a difference. */
const WALL_YARDS = 10;
/** The most and the least steps that a straight stretch is tried over, and how many are skipped between two tries. */
const LONGEST_STRETCH = 160;
const SHORTEST_STRETCH = 2;
const STRETCH_STEP = 3;
/** A straight stretch may cost this many times as much. */
const STRETCH_SLACK = 1.01;
/** A place is the middle of up to this many places before and after it. */
const MOST_SMOOTHED = 16;
/** Yards from a wall that a smoothed place keeps, unless the leg was closer already. */
const WALL_GAP = 2;
const SMOOTHED_WALL_SHARE = 0.7;
const FLOOR_REACH = 1.5;

/** The number of the direction for each step of one square, by (row + 1) * 3 + column + 1. */
const DIRECTION_NUMBERS = countTo(9).map((step) => DIRECTIONS.findIndex(([row, column]) => row === Math.floor(step / 3) - 1 && column === (step % 3) - 1));

/** Measures the yards from every floor to the closest wall or edge, up to `WALL_YARDS`. */
const measureWallYards = (grid: FloorGrid): Float32Array => {
  const { squares, columnCount, neighbors, edgeSteps } = grid;
  const yards = new Float32Array(squares.length).fill(WALL_YARDS);
  const walls = new Int32Array(squares.length).fill(-1);
  const measureTo = (floor: number, wall: number): number => {
    const [square, wallSquare] = [squares[floor] ?? 0, squares[wall] ?? 0];
    return Math.hypot(Math.floor(square / columnCount) - Math.floor(wallSquare / columnCount), (square % columnCount) - (wallSquare % columnCount)) * SQUARE;
  };
  let changed: number[] = [];
  for (const [floor, steps] of edgeSteps.entries()) {
    if (steps > 0) continue;
    yards[floor] = 0;
    walls[floor] = floor;
    changed.push(floor);
  }
  // Each floor tells the ones around it which wall it is closest to.
  while (changed.length > 0) {
    const next: number[] = [];
    for (const floor of changed) {
      const wall = walls[floor] ?? 0;
      for (const neighbor of neighbors.subarray(floor * NEIGHBOR_COUNT, (floor + 1) * NEIGHBOR_COUNT)) {
        if (neighbor < 0) continue;
        const distance = measureTo(neighbor, wall);
        if (distance >= (yards[neighbor] ?? 0) - 1e-3) continue;
        yards[neighbor] = distance;
        walls[neighbor] = wall;
        next.push(neighbor);
      }
    }
    changed = next;
  }
  return yards;
};

/** Lists the floors of a straight line from one floor to another without the first one, or null when something is between them. */
const listStraight = (grid: FloorGrid, from: number, to: number): readonly number[] | null => {
  const [start, end] = [findSquare(grid, from), findSquare(grid, to)];
  const steps = Math.max(Math.abs(end.row - start.row), Math.abs(end.column - start.column));
  const floors: number[] = [];
  let floor = from;
  let { row, column } = start;
  for (let step = 1; step <= steps; step += 1) {
    const nextRow = Math.round(start.row + ((end.row - start.row) * step) / steps);
    const nextColumn = Math.round(start.column + ((end.column - start.column) * step) / steps);
    const direction = DIRECTION_NUMBERS[(nextRow - row + 1) * 3 + nextColumn - column + 1] ?? 0;
    floor = grid.neighbors[floor * NEIGHBOR_COUNT + direction] ?? -1;
    if (floor < 0) return null;
    floors.push(floor);
    [row, column] = [nextRow, nextColumn];
  }
  return floor === to ? floors : null;
};

const measureSquares = (grid: FloorGrid, from: number, to: number): number => {
  const [start, end] = [findSquare(grid, from), findSquare(grid, to)];
  return Math.hypot(start.row - end.row, start.column - end.column) * SQUARE;
};

const findShortcut = (grid: FloorGrid, from: number, to: number, { findShare, findExtra }: Toll): Shortcut | null => {
  const floors = listStraight(grid, from, to);
  if (!floors) return null;
  const yards = measureSquares(grid, from, to) / floors.length;
  const cost = floors.reduce((total, floor, index) => total + yards * (1 + findShare(floor)) + findExtra(floors[index - 1] ?? from, floor), 0);
  return { floors, cost };
};

/** Adds up what a leg costs to each of its floors. */
const addCosts = (grid: FloorGrid, leg: readonly number[], { findShare, findExtra }: Toll): readonly number[] => {
  let total = 0;
  return leg.map((floor, index) => {
    const previous = leg[index - 1];
    if (previous !== undefined) total = total + measureSquares(grid, previous, floor) * (1 + findShare(floor)) + findExtra(previous, floor);
    return total;
  });
};

/** Makes every stretch of a leg straight where that costs no more. */
const straightenLeg = (grid: FloorGrid, leg: readonly number[], toll: Toll): readonly number[] => {
  const costs = addCosts(grid, leg, toll);
  const straightened = leg.slice(0, 1);
  /** Finds the longest straight stretch from a place of the leg, and where it ends. */
  const findStretch = (start: number): { readonly end: number; readonly floors: readonly number[] } => {
    for (let end = Math.min(leg.length - 1, start + LONGEST_STRETCH); end > start + SHORTEST_STRETCH; end -= STRETCH_STEP) {
      const shortcut = findShortcut(grid, leg[start] ?? 0, leg[end] ?? 0, toll);
      if (shortcut && shortcut.cost <= ((costs[end] ?? 0) - (costs[start] ?? 0)) * STRETCH_SLACK) return { end, floors: shortcut.floors };
    }
    return { end: start + 1, floors: leg.slice(start + 1, start + 2) };
  };
  for (let start = 0; start < leg.length - 1; ) {
    const { end, floors } = findStretch(start);
    straightened.push(...floors);
    start = end;
  }
  return straightened;
};

/** Finds the middle of a place on a line and those around it. The closer ones count more. */
const findMiddle = (line: readonly Place[], index: number, reach: number): Place => {
  let [x, y, z, weight] = [0, 0, 0, 0];
  for (let other = index - reach; other <= index + reach; other += 1) {
    const share = reach + 1 - Math.abs(other - index);
    const place = line[other] ?? { x: 0, y: 0, z: 0 };
    x += place.x * share;
    y += place.y * share;
    z += place.z * share;
    weight += share;
  }
  return { x: x / weight, y: y / weight, z: z / weight };
};

/** Lets how far each place is smoothed change by one at most from one to the next, because the line would kink there. */
const evenReaches = (reaches: readonly number[]): readonly number[] => {
  const evened = [...reaches];
  for (let index = 1; index < evened.length; index += 1) evened[index] = Math.min(evened[index] ?? 0, (evened[index - 1] ?? 0) + 1);
  for (let index = evened.length - 2; index >= 0; index -= 1) evened[index] = Math.min(evened[index] ?? 0, (evened[index + 1] ?? 0) + 1);
  return evened;
};

/** Gives the places of a leg without the corners of the grid. Its ends stay where they are, and it cuts through no wall. */
const smoothLeg = (grid: FloorGrid, leg: readonly number[], wallYards: Float32Array): readonly Place[] => {
  const isFree = (place: Place, floor: number): boolean => {
    const under = findFloor(grid, place, FLOOR_REACH);
    return under !== null && (wallYards[under] ?? 0) >= Math.min(WALL_GAP, (wallYards[floor] ?? 0) * SMOOTHED_WALL_SHARE);
  };
  const smoothOnce = (line: readonly Place[]): readonly Place[] => {
    const reaches = leg.map((floor, index) => {
      let reach = Math.min(MOST_SMOOTHED, index, leg.length - 1 - index);
      while (reach > 0 && !isFree(findMiddle(line, index, reach), floor)) reach -= reach > 6 ? 2 : 1;
      return reach;
    });
    return evenReaches(reaches).map((reach, index) => findMiddle(line, index, reach));
  };
  return smoothOnce(smoothOnce(leg.map((floor) => findPlace(grid, floor))));
};

export { WALL_YARDS, listStraight, measureWallYards, smoothLeg, straightenLeg };
export type { Toll };
