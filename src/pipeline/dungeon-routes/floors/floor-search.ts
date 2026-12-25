// Finds floors of a dungeon: the one at a place, the ones that can be walked to, and the ones in sight.
import type { Place } from '../../dungeons/places/spawn-file.ts';
import { DIRECTIONS, DROP_COUNT, type FloorGrid, NEIGHBOR_COUNT } from './floor-grid.ts';
import { SQUARE } from './surfaces.ts';

/** Where a square is in the grid. */
interface SquarePlace {
  readonly row: number;
  readonly column: number;
}

/** A height counts this many times as much as the same yards to the side when looking for the closest floor. */
const HEIGHT_WEIGHT = 1.5;
/** Yards from the ground to the eyes. */
const EYE_HEIGHT = 1.7;
/** A mob notices nobody who is this many yards higher or lower, because that is another storey. */
const SAME_STOREY = 6;
const STRAIGHT_COUNT = 4;

const findSquare = ({ squares, columnCount }: FloorGrid, floor: number): SquarePlace => {
  const square = squares[floor] ?? 0;
  return { row: Math.floor(square / columnCount), column: square % columnCount };
};

/** Finds the middle of a floor, in world yards. */
const findPlace = (grid: FloorGrid, floor: number): Place => {
  const { row, column } = findSquare(grid, floor);
  return { x: grid.north - (row + 0.5) * SQUARE, y: grid.west - (column + 0.5) * SQUARE, z: grid.heights[floor] ?? 0 };
};

/** Visits the squares within some yards of another one, with the yards between them. */
const visitSquares = ({ rowCount, columnCount }: FloorGrid, center: SquarePlace, reach: number, visit: (square: number, yards: number) => void): void => {
  const span = Math.ceil(reach / SQUARE);
  for (let row = Math.max(0, center.row - span); row <= Math.min(rowCount - 1, center.row + span); row += 1) {
    for (let column = Math.max(0, center.column - span); column <= Math.min(columnCount - 1, center.column + span); column += 1) {
      const yards = Math.hypot(row - center.row, column - center.column) * SQUARE;
      if (yards <= reach) visit(row * columnCount + column, yards);
    }
  }
};

/** Finds the closest floor within some yards of a place. With `among`, only the floors that it marks count. */
const findFloor = (grid: FloorGrid, { x, y, z }: Place, reach: number, among?: Uint8Array): number | null => {
  const { north, west, firstFloors, heights } = grid;
  const center = { row: Math.floor((north - x) / SQUARE), column: Math.floor((west - y) / SQUARE) };
  let closest: number | null = null;
  let least = Infinity;
  visitSquares(grid, center, reach, (square, yards) => {
    for (let floor = firstFloors[square] ?? 0; floor < (firstFloors[square + 1] ?? 0); floor += 1) {
      if (among && among[floor] !== 1) continue;
      const distance = Math.hypot(yards, ((heights[floor] ?? 0) - z) * HEIGHT_WEIGHT);
      if (distance >= least || distance > reach) continue;
      least = distance;
      closest = floor;
    }
  });
  return closest;
};

/** Marks every floor that can be walked to and back from a floor, next to those that are marked already. */
const markWalkable = ({ neighbors }: FloorGrid, start: number, marks: Uint8Array): void => {
  const left = [start];
  marks[start] = 1;
  for (let floor = left.pop(); floor !== undefined; floor = left.pop()) {
    for (let index = floor * NEIGHBOR_COUNT; index < (floor + 1) * NEIGHBOR_COUNT; index += 1) {
      const next = neighbors[index] ?? -1;
      if (next < 0 || marks[next] === 1) continue;
      marks[next] = 1;
      left.push(next);
    }
  }
};

/** Marks every floor that can be walked or dropped to from a floor. */
const findReachable = ({ neighbors, drops, squares }: FloorGrid, start: number): Uint8Array => {
  const marks = new Uint8Array(squares.length);
  const left = [start];
  marks[start] = 1;
  const visit = (next: number): void => {
    if (next < 0 || marks[next] === 1) return;
    marks[next] = 1;
    left.push(next);
  };
  for (let floor = left.pop(); floor !== undefined; floor = left.pop()) {
    for (let index = floor * NEIGHBOR_COUNT; index < (floor + 1) * NEIGHBOR_COUNT; index += 1) visit(neighbors[index] ?? -1);
    for (let index = floor * DROP_COUNT; index < (floor + 1) * DROP_COUNT; index += 1) visit(drops[index] ?? -1);
  }
  return marks;
};

/** Measures the yards on foot from the closest of some floors to every floor. A floor that is too far away has `Infinity`. */
const measureWalks = ({ neighbors, squares }: FloorGrid, starts: Iterable<number>, reach: number): Float32Array => {
  const yards = new Float32Array(squares.length).fill(Infinity);
  let edge = [...new Set(starts)];
  for (const floor of edge) yards[floor] = 0;
  for (let walked = SQUARE; edge.length > 0 && walked < reach; walked += SQUARE) {
    const next: number[] = [];
    for (const floor of edge) {
      for (let index = floor * NEIGHBOR_COUNT; index < floor * NEIGHBOR_COUNT + STRAIGHT_COUNT; index += 1) {
        const neighbor = neighbors[index] ?? -1;
        if (neighbor < 0 || yards[neighbor] !== Infinity) continue;
        yards[neighbor] = walked;
        next.push(neighbor);
      }
    }
    edge = next;
  }
  return yards;
};

/** Lists the floors within some yards on foot of a floor, and the floor itself. */
const listNearby = ({ neighbors }: FloorGrid, start: number, reach: number): readonly number[] => {
  const most = reach / SQUARE;
  const walks = new Map([[start, 0]]);
  const left = [{ floor: start, steps: 0 }];
  for (const { floor, steps } of left) {
    if (steps >= most) continue;
    for (const direction of DIRECTIONS.keys()) {
      const next = neighbors[floor * NEIGHBOR_COUNT + direction] ?? -1;
      const total = steps + (direction < STRAIGHT_COUNT ? 1 : Math.SQRT2);
      if (next < 0 || total > most || (walks.get(next) ?? Infinity) <= total) continue;
      walks.set(next, total);
      left.push({ floor: next, steps: total });
    }
  }
  return [...walks.keys()];
};

/** Whether nothing solid is on the line between two pairs of eyes. */
const isClear = ({ firstSolids, solids, columnCount }: FloorGrid, from: SquarePlace & { readonly height: number }, to: SquarePlace & { readonly height: number }): boolean => {
  const steps = Math.max(Math.abs(to.row - from.row), Math.abs(to.column - from.column));
  for (let step = 1; step < steps; step += 1) {
    const square = Math.round(from.row + ((to.row - from.row) * step) / steps) * columnCount + Math.round(from.column + ((to.column - from.column) * step) / steps);
    const height = from.height + ((to.height - from.height) * step) / steps;
    for (let part = firstSolids[square] ?? 0; part < (firstSolids[square + 1] ?? 0); part += 1) {
      if ((solids[part * 2] ?? 0) <= height && (solids[part * 2 + 1] ?? 0) >= height) return false;
    }
  }
  return true;
};

/** Lists the floors within some yards of a floor where someone who stands there would be seen. */
const listVisible = (grid: FloorGrid, start: number, reach: number): readonly number[] => {
  const { firstFloors, heights, columnCount } = grid;
  const from = { ...findSquare(grid, start), height: (heights[start] ?? 0) + EYE_HEIGHT };
  const visible: number[] = [];
  visitSquares(grid, from, reach, (square, yards) => {
    for (let floor = firstFloors[square] ?? 0; floor < (firstFloors[square + 1] ?? 0); floor += 1) {
      const height = heights[floor] ?? 0;
      const rise = height - (heights[start] ?? 0);
      if (Math.abs(rise) > SAME_STOREY || Math.hypot(yards, rise) > reach) continue;
      if (isClear(grid, from, { row: Math.floor(square / columnCount), column: square % columnCount, height: height + EYE_HEIGHT })) visible.push(floor);
    }
  });
  return visible;
};

export { findFloor, findPlace, findReachable, findSquare, listNearby, listVisible, markWalkable, measureWalks, visitSquares };
export type { SquarePlace };
