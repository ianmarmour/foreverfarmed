// Builds small zones out of squares, for tests.
import { countTo } from '../requests/batch.ts';
import { SQUARE_YARDS } from '../client/terrain.ts';
import type { Attacker } from '../nodes/attackers.ts';
import type { ZoneGrid } from '../paths/zone-grid.ts';

/** What the squares of a test zone have, by row and column. */
interface ZoneSketch {
  readonly rowCount: number;
  readonly columnCount: number;
  /** The height at a corner, which may be between two squares. */
  readonly findHeight?: (row: number, column: number) => number;
  /** The height of the water, or NaN. */
  readonly findWater?: (row: number, column: number) => number;
  readonly isHole?: (row: number, column: number) => boolean;
}

/** Creates a zone whose north-west corner is at the middle of the world. */
const createTestZone = ({ rowCount, columnCount, findHeight = () => 0, findWater = () => Number.NaN, isHole = () => false }: ZoneSketch): ZoneGrid => {
  const listSquares = <Value>(find: (row: number, column: number) => Value): readonly Value[] =>
    countTo(rowCount * columnCount).map((square) => find(Math.floor(square / columnCount), square % columnCount));
  return {
    box: [-rowCount * SQUARE_YARDS, -columnCount * SQUARE_YARDS, 0, 0],
    rowCount,
    columnCount,
    corners: Float32Array.from(countTo((rowCount + 1) * (columnCount + 1)), (corner) => findHeight(Math.floor(corner / (columnCount + 1)), corner % (columnCount + 1))),
    middles: Float32Array.from(listSquares((row, column) => findHeight(row + 0.5, column + 0.5))),
    water: Float32Array.from(listSquares(findWater)),
    isHole: Uint8Array.from(listSquares((row, column) => Number(isHole(row, column)))),
    isKnown: new Uint8Array(rowCount * columnCount).fill(1),
  };
};

/** Creates a level floor of a model over some squares: the first row and column, and the ones behind the last. */
const createModelFloor = ([firstRow, firstColumn, endRow, endColumn]: readonly [number, number, number, number], height: number): Float32Array => {
  const [north, west, south, east] = [-firstRow, -firstColumn, -endRow, -endColumn].map((squares) => squares * SQUARE_YARDS);
  const corners = [[south, east], [north, east], [north, west], [south, east], [north, west], [south, west]];
  return Float32Array.from(corners.flatMap(([x = 0, y = 0]) => [x, y, height]));
};

const createAttacker = (x: number, y: number, changes: Partial<Attacker> = {}): Attacker => ({ x, y, level: 60, health: 3500, damagePerSecond: 100, isElite: false, ...changes });

export { createAttacker, createModelFloor, createTestZone };
