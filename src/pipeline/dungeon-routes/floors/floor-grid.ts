// Everywhere that a character can stand inside a dungeon, from the game client's own walls and floors. Over a grid of small
// squares, each surface that isn't too steep and has room above it is a floor. A square can have several floors, one above the
// other. Floors in squares next to each other connect when the step between them is low enough. A lower floor is a drop,
// which goes only one way. Walls are solid, so they separate what they stand between.
import type { Box } from '../../client/models.ts';
import { type GridFrame, SQUARE, type Slices, cutSurfaces } from './surfaces.ts';

/** The floors of a dungeon. A floor is a number, and every list below has its properties at that place. */
interface FloorGrid extends GridFrame {
  /** The square that each floor is in: its row times the number of columns, plus its column. */
  readonly squares: Int32Array;
  readonly heights: Float32Array;
  /** Where the floors of each square start in the lists. They end where those of the next square start, the lowest first. */
  readonly firstFloors: Int32Array;
  /** Eight floors around each floor, in the order of `DIRECTIONS`, or -1 where there is none. */
  readonly neighbors: Int32Array;
  /** Four floors to drop down to, in the first four directions, or -1 where there is none. */
  readonly drops: Int32Array;
  /** How many steps it is to the nearest edge or wall, up to 6. */
  readonly edgeSteps: Uint8Array;
  /** Where the solid parts of each square start in `solids`, counted in parts. */
  readonly firstSolids: Int32Array;
  /** The bottom and the top of each solid part. */
  readonly solids: Float32Array;
}

/** Something solid in a square, such as a floor or a wall. */
interface Solid {
  readonly bottom: number;
  top: number;
  isWalkable: boolean;
}

/** The floors and the solid parts of all squares, before the floors are connected. */
interface Columns extends Pick<FloorGrid, 'squares' | 'heights' | 'firstFloors' | 'firstSolids' | 'solids'> {
  /** The height of what is above each floor. */
  readonly ceilings: Float32Array;
}

/** The squares around a square: rows and columns to add. The straight ones come first. */
const DIRECTIONS: readonly (readonly [row: number, column: number])[] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
/** The two straight directions that each diagonal one is between. */
const DIAGONALS: readonly (readonly [number, number])[] = [[0, 2], [0, 3], [1, 2], [1, 3]];
const NEIGHBOR_COUNT = 8;
const DROP_COUNT = 4;

/** Yards of room that a character needs. */
const HEADROOM = 1.9;
/** Yards up or down from one square to the next that a character walks, such as stairs and ramps up to about 60 degrees. */
const HIGHEST_STEP = 1;
/**
 * Yards that a group drops down from a ledge. A fall of 14 yards costs no health, but with those a route through Lower
 * Blackrock Spire went from one storey straight down to a boss on another.
 */
const DEEPEST_DROP = 6;
/** Slices this close above each other are one solid part, in yards. */
const TOUCHING = 0.05;
/** Slices whose tops are this close are one surface, in yards. */
const SAME_SURFACE = 0.35;
const MOST_EDGE_STEPS = 6;

/** Sorts slices by square. Returns where each square starts in `order`, which lists the slices. */
const sortBySquare = ({ count, squares }: Slices, squareCount: number): { readonly starts: Int32Array; readonly order: Int32Array } => {
  const starts = new Int32Array(squareCount + 1);
  for (let slice = 0; slice < count; slice += 1) starts[(squares[slice] ?? 0) + 1] = (starts[(squares[slice] ?? 0) + 1] ?? 0) + 1;
  for (let square = 0; square < squareCount; square += 1) starts[square + 1] = (starts[square + 1] ?? 0) + (starts[square] ?? 0);
  const next = starts.slice();
  const order = new Int32Array(count);
  for (let slice = 0; slice < count; slice += 1) {
    const square = squares[slice] ?? 0;
    const position = next[square] ?? 0;
    order[position] = slice;
    next[square] = position + 1;
  }
  return { starts, order };
};

/** Joins the slices of a square that touch into solid parts, from the bottom up. The highest slice decides whether to stand on it. */
const joinSlices = (list: Int32Array, { bottoms, tops, isWalkable }: Slices): readonly Solid[] => {
  const solids: Solid[] = [];
  for (const slice of [...list].sort((first, second) => (bottoms[first] ?? 0) - (bottoms[second] ?? 0))) {
    const [bottom, top, canWalk] = [bottoms[slice] ?? 0, tops[slice] ?? 0, isWalkable[slice] === 1];
    const last = solids.at(-1);
    if (!last || bottom > last.top + TOUCHING) {
      solids.push({ bottom, top, isWalkable: canWalk });
      continue;
    }
    if (Math.abs(top - last.top) <= SAME_SURFACE) last.isWalkable ||= canWalk;
    else if (top > last.top) last.isWalkable = canWalk;
    last.top = Math.max(last.top, top);
  }
  return solids;
};

const stackColumns = (slices: Slices, squareCount: number): Columns => {
  const { starts, order } = sortBySquare(slices, squareCount);
  const [squares, heights, ceilings, parts]: [number[], number[], number[], number[]] = [[], [], [], []];
  const firstFloors = new Int32Array(squareCount + 1);
  const firstSolids = new Int32Array(squareCount + 1);
  for (let square = 0; square < squareCount; square += 1) {
    firstFloors[square] = squares.length;
    firstSolids[square] = parts.length / 2;
    const solids = joinSlices(order.subarray(starts[square], starts[square + 1]), slices);
    for (const [index, { bottom, top, isWalkable }] of solids.entries()) {
      parts.push(bottom, top);
      const ceiling = solids[index + 1]?.bottom ?? Infinity;
      if (!isWalkable || ceiling - top < HEADROOM) continue;
      squares.push(square);
      heights.push(top);
      ceilings.push(ceiling);
    }
  }
  firstFloors[squareCount] = squares.length;
  firstSolids[squareCount] = parts.length / 2;
  return { squares: Int32Array.from(squares), heights: Float32Array.from(heights), ceilings: Float32Array.from(ceilings), firstFloors, firstSolids, solids: Float32Array.from(parts) };
};

/** Finds the square next to another one, or null at the side of the grid. */
const findNextSquare = ({ rowCount, columnCount }: GridFrame, square: number, direction: number): number | null => {
  const [rowStep = 0, columnStep = 0] = DIRECTIONS[direction] ?? [];
  const row = Math.floor(square / columnCount) + rowStep;
  const column = (square % columnCount) + columnStep;
  return row < 0 || column < 0 || row >= rowCount || column >= columnCount ? null : row * columnCount + column;
};

/** Finds the floor of a square to step to from a floor, and the one to drop to, or -1 where there is none. */
const findSteps = ({ heights, ceilings, firstFloors }: Columns, floor: number, square: number): readonly [step: number, drop: number] => {
  const [height, ceiling] = [heights[floor] ?? 0, ceilings[floor] ?? 0];
  let step = -1;
  let drop = -1;
  let smallest = Infinity;
  for (let other = firstFloors[square] ?? 0; other < (firstFloors[square + 1] ?? 0); other += 1) {
    const otherHeight = heights[other] ?? 0;
    if (Math.min(ceiling, ceilings[other] ?? 0) - Math.max(height, otherHeight) < HEADROOM) continue;
    const rise = otherHeight - height;
    if (Math.abs(rise) > HIGHEST_STEP) {
      if (rise < 0 && rise >= -DEEPEST_DROP) drop = other;
    } else if (Math.abs(rise) < smallest) {
      smallest = Math.abs(rise);
      step = other;
    }
  }
  return [step, step >= 0 ? -1 : drop];
};

/** Connects each floor to the ones around it. A diagonal step needs both ways around the corner to be open. */
const connectFloors = (frame: GridFrame, columns: Columns): Pick<FloorGrid, 'neighbors' | 'drops'> => {
  const { squares } = columns;
  const neighbors = new Int32Array(squares.length * NEIGHBOR_COUNT).fill(-1);
  const drops = new Int32Array(squares.length * DROP_COUNT).fill(-1);
  for (const [floor, square] of squares.entries()) {
    for (let direction = 0; direction < DROP_COUNT; direction += 1) {
      const next = findNextSquare(frame, square, direction);
      if (next === null) continue;
      const [step, drop] = findSteps(columns, floor, next);
      neighbors[floor * NEIGHBOR_COUNT + direction] = step;
      drops[floor * DROP_COUNT + direction] = drop;
    }
  }
  const findNeighbor = (floor: number, direction: number): number => (floor < 0 ? -1 : (neighbors[floor * NEIGHBOR_COUNT + direction] ?? -1));
  for (const floor of squares.keys()) {
    for (const [index, [first, second]] of DIAGONALS.entries()) {
      const corner = findNeighbor(findNeighbor(floor, first), second);
      if (corner >= 0 && corner === findNeighbor(findNeighbor(floor, second), first)) neighbors[floor * NEIGHBOR_COUNT + DROP_COUNT + index] = corner;
    }
  }
  return { neighbors, drops };
};

/** Counts the steps from each floor to the nearest one that misses a straight neighbor. */
const countEdgeSteps = (neighbors: Int32Array): Uint8Array => {
  const floorCount = neighbors.length / NEIGHBOR_COUNT;
  const edgeSteps = new Uint8Array(floorCount).fill(MOST_EDGE_STEPS);
  const listStraight = (floor: number): Int32Array => neighbors.subarray(floor * NEIGHBOR_COUNT, floor * NEIGHBOR_COUNT + DROP_COUNT);
  let reached: number[] = [];
  for (let floor = 0; floor < floorCount; floor += 1) {
    if (!listStraight(floor).includes(-1)) continue;
    edgeSteps[floor] = 0;
    reached.push(floor);
  }
  for (let steps = 1; steps < MOST_EDGE_STEPS; steps += 1) {
    const next: number[] = [];
    for (const floor of reached) {
      for (const neighbor of listStraight(floor)) {
        if (neighbor < 0 || (edgeSteps[neighbor] ?? 0) <= steps) continue;
        edgeSteps[neighbor] = steps;
        next.push(neighbor);
      }
    }
    reached = next;
  }
  return edgeSteps;
};

/** Finds the floors inside a box from the solid triangles, nine numbers each in world yards. */
const createFloorGrid = (solids: readonly Float32Array[], box: Box): FloorGrid => {
  const north = Math.ceil(box.north / SQUARE) * SQUARE;
  const west = Math.ceil(box.west / SQUARE) * SQUARE;
  const frame = { north, west, rowCount: Math.ceil((north - box.south) / SQUARE) + 1, columnCount: Math.ceil((west - box.east) / SQUARE) + 1 };
  const { ceilings, ...columns } = stackColumns(cutSurfaces(solids, box, frame), frame.rowCount * frame.columnCount);
  const { neighbors, drops } = connectFloors(frame, { ...columns, ceilings });
  return { ...frame, ...columns, neighbors, drops, edgeSteps: countEdgeSteps(neighbors) };
};

export { DIRECTIONS, DROP_COUNT, NEIGHBOR_COUNT, createFloorGrid };
export type { FloorGrid };
