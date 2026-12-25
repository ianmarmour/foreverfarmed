// Everything in a zone that a rider can stand on: the ground, the water, and the floors of caves and buildings.
import { countTo } from '../requests/batch.ts';
import type { ModelFloor, ModelFloors } from './model-floors.ts';
import { type GridPlace, type ZoneGrid, measureSlope } from './zone-grid.ts';

/** All floors of a zone. The first ones are the squares of the ground in their own order, and those of models follow. */
interface ZoneFloors {
  readonly grid: ZoneGrid;
  /** What each floor is for travel: one of the numbers in `KINDS`. */
  readonly kinds: Uint8Array;
  /** The height that a rider is at: the floor's own, or that of the water when it is deep enough to swim. */
  readonly heights: Float32Array;
  /** The square that each floor is on. */
  readonly squares: Int32Array;
  /** Whether each floor belongs to a model. The ground and a model meet only at a hole in the ground, never through rock. */
  readonly isModel: Uint8Array;
  /** The first model floor of each square. Those of a square end where the next square's start. */
  readonly firstFloors: Int32Array;
}

/** Nobody can stand on a cliff, but a fall can go down along it. */
const KINDS = { none: 0, easy: 1, steep: 2, water: 3, cliff: 4 } as const;
/** Yards up for each yard to the side that a mount climbs, and from which on it is slow. */
const STEEPEST = Math.tan((45 * Math.PI) / 180);
const EASY = Math.tan((30 * Math.PI) / 180);
/** Water this many yards deep is swum through. */
const SWIM_DEPTH = 1.6;
/** Yards from the height of a vein to the floor that it is gathered from. */
const VEIN_REACH = 6;
/** What a square to the side counts when looking for the best place to stand. */
const SIDE_COST = 0.1;

const NO_MODELS: ModelFloors = { mouths: new Map(), floors: new Map() };

const findKind = (slope: number): number => {
  if (slope > STEEPEST) return KINDS.cliff;
  return slope > EASY ? KINDS.steep : KINDS.easy;
};

/** Finds the kind of a model's floor. Its slope is as exact as the numbers in the game's files. */
const findModelKind = ({ slope }: ModelFloor): number => findKind(Math.fround(slope));

/** Finds the kind and the height of the ground on a square. */
const describeGround = (grid: ZoneGrid, mouth: ModelFloor | undefined, square: number): readonly [kind: number, height: number] => {
  if (grid.isKnown[square] !== 1) return [KINDS.none, 0];
  if (grid.isHole[square] === 1) return mouth ? [findModelKind(mouth), mouth.height] : [KINDS.none, 0];
  const [ground, water] = [grid.middles[square] ?? 0, grid.water[square] ?? Number.NaN];
  return water - ground > SWIM_DEPTH ? [KINDS.water, water] : [findKind(measureSlope(grid, square)), ground];
};

const createZoneFloors = (grid: ZoneGrid, { mouths, floors }: ModelFloors = NO_MODELS): ZoneFloors => {
  const squareCount = grid.rowCount * grid.columnCount;
  const ofModels = [...floors].toSorted(([first], [second]) => first - second).flatMap(([square, all]) => all.map((floor) => ({ square, floor })));
  const floorCount = squareCount + ofModels.length;
  const [kinds, heights, squares] = [new Uint8Array(floorCount), new Float32Array(floorCount), new Int32Array(floorCount)];
  for (let square = 0; square < squareCount; square += 1) {
    const [kind, height] = describeGround(grid, mouths.get(square), square);
    kinds[square] = kind;
    heights[square] = height;
    squares[square] = square;
  }
  for (const [index, { square, floor }] of ofModels.entries()) {
    kinds[squareCount + index] = findModelKind(floor);
    heights[squareCount + index] = floor.height;
    squares[squareCount + index] = square;
  }
  const isModel = new Uint8Array(floorCount).fill(1);
  isModel.set(grid.isHole);
  const firstFloors = new Int32Array(squareCount + 1).fill(squareCount);
  for (let square = 0; square < squareCount; square += 1) firstFloors[square + 1] = (firstFloors[square] ?? 0) + (floors.get(square)?.length ?? 0);
  return { grid, kinds, heights, squares, isModel, firstFloors };
};

/** Lists the floors on a square and on the eight around it that someone can stand on, with what the way to the side counts. */
const listStands = ({ grid: { rowCount, columnCount }, kinds, firstFloors }: ZoneFloors, center: GridPlace): readonly (readonly [floor: number, cost: number])[] =>
  countTo(9).flatMap((index) => {
    const [down, right] = [Math.floor(index / 3) - 1, (index % 3) - 1];
    const [row, column] = [center.row + down, center.column + right];
    if (row < 0 || column < 0 || row >= rowCount || column >= columnCount) return [];
    const square = row * columnCount + column;
    const first = firstFloors[square] ?? 0;
    const floors = [square, ...countTo((firstFloors[square + 1] ?? 0) - first).map((offset) => first + offset)];
    const canStand = (floor: number): boolean => kinds[floor] !== KINDS.none && kinds[floor] !== KINDS.cliff;
    return floors.filter(canStand).map((floor) => [floor, Math.hypot(down, right) * SIDE_COST] as const);
  });

/** Finds the floor that a node is gathered from: the closest one to its height when that is known, or the easiest ground. */
const findStand = (floors: ZoneFloors, square: GridPlace, height: number | null): number | null => {
  const stands = listStands(floors, square);
  const findBest = (listed: typeof stands, limit: number, measure: (floor: number) => number): number | null => {
    let [best, least]: [number | null, number] = [null, limit];
    for (const [floor, cost] of listed) {
      const total = measure(floor) + cost;
      if (total < least) [best, least] = [floor, total];
    }
    return best;
  };
  const closest = height === null ? null : findBest(stands, VEIN_REACH, (floor) => Math.abs((floors.heights[floor] ?? 0) - height));
  const ground = stands.filter(([floor]) => floor < floors.grid.rowCount * floors.grid.columnCount);
  return closest ?? findBest(ground, Infinity, (floor) => (floors.kinds[floor] ?? 0) - 1);
};

export { KINDS, STEEPEST, createZoneFloors, findStand };
export type { ZoneFloors };
