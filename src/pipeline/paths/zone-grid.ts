// The ground of a zone on one grid, for travel between its herbs and ores.
import type { MapPlace, ZoneBox } from '../../domain/zone.ts';
import { countTo } from '../requests/batch.ts';
import { SQUARES, SQUARE_YARDS, type TerrainBlock, findCorner, findMiddle } from '../client/terrain.ts';

/** The ground in squares. Rows count from the north, and columns from the west. */
interface ZoneGrid {
  readonly box: ZoneBox;
  readonly rowCount: number;
  readonly columnCount: number;
  /** The heights of the corners of all squares, which have one row and one column more. */
  readonly corners: Float32Array;
  /** The height in the middle of each square. */
  readonly middles: Float32Array;
  /** The height of the water over each square, or NaN where there is none. */
  readonly water: Float32Array;
  /** Whether each square is a hole, such as the mouth of a cave, where a model has the ground. */
  readonly isHole: Uint8Array;
  /** Whether a tile has ground there. */
  readonly isKnown: Uint8Array;
}

/** A place on a grid. A whole number is the edge of a square. */
interface GridPlace {
  readonly row: number;
  readonly column: number;
}

/** Finds how many squares the corner of a grid is from the middle of the world. The blocks of ground start at whole squares. */
const findGridCorner = ([, , north, west]: ZoneBox): GridPlace => ({ row: Math.floor(north / SQUARE_YARDS), column: Math.floor(west / SQUARE_YARDS) });

const addBlock = (grid: ZoneGrid, corner: GridPlace, { x, y, heights, isHole, water }: TerrainBlock): void => {
  const { rowCount, columnCount } = grid;
  const [firstRow, firstColumn] = [corner.row - Math.round(x / SQUARE_YARDS), corner.column - Math.round(y / SQUARE_YARDS)];
  for (const index of countTo((SQUARES + 1) ** 2)) {
    const [rowInBlock, columnInBlock] = [Math.floor(index / (SQUARES + 1)), index % (SQUARES + 1)];
    const [row, column] = [firstRow + rowInBlock, firstColumn + columnInBlock];
    if (row < 0 || row > rowCount || column < 0 || column > columnCount) continue;
    grid.corners[row * (columnCount + 1) + column] = heights[findCorner(rowInBlock, columnInBlock)] ?? 0;
    if (rowInBlock === SQUARES || columnInBlock === SQUARES || row === rowCount || column === columnCount) continue;
    const [square, squareInBlock] = [row * columnCount + column, rowInBlock * SQUARES + columnInBlock];
    grid.middles[square] = heights[findMiddle(rowInBlock, columnInBlock)] ?? 0;
    grid.isKnown[square] = 1;
    if (isHole[squareInBlock] === 1) grid.isHole[square] = 1;
    const surface = water?.[squareInBlock] ?? Number.NaN;
    if (!Number.isNaN(surface)) grid.water[square] = surface;
  }
};

const createZoneGrid = (box: ZoneBox, blocks: Iterable<TerrainBlock>): ZoneGrid => {
  const [south, east, north, west] = box;
  const [rowCount, columnCount] = [Math.ceil((north - south) / SQUARE_YARDS), Math.ceil((west - east) / SQUARE_YARDS)];
  const squareCount = rowCount * columnCount;
  const grid: ZoneGrid = {
    box,
    rowCount,
    columnCount,
    corners: new Float32Array((rowCount + 1) * (columnCount + 1)).fill(Number.NaN),
    middles: new Float32Array(squareCount).fill(Number.NaN),
    water: new Float32Array(squareCount).fill(Number.NaN),
    isHole: new Uint8Array(squareCount),
    isKnown: new Uint8Array(squareCount),
  };
  const corner = findGridCorner(box);
  for (const block of blocks) addBlock(grid, corner, block);
  return grid;
};

/** Finds where a place on the zone map is on the grid. */
const findGridPlace = ({ rowCount, columnCount }: ZoneGrid, { x, y }: MapPlace): GridPlace => ({ row: (y / 100) * rowCount, column: (x / 100) * columnCount });

/** Measures how steep a square is, as yards up for each yard to the side. */
const measureSlope = ({ columnCount, corners }: ZoneGrid, square: number): number => {
  const northWest = square + Math.floor(square / columnCount);
  const southWest = northWest + columnCount + 1;
  const readCorner = (index: number): number => corners[index] ?? 0;
  const [first, second, third, fourth] = [readCorner(northWest), readCorner(northWest + 1), readCorner(southWest), readCorner(southWest + 1)];
  return Math.hypot((second + fourth - first - third) / (2 * SQUARE_YARDS), (third + fourth - first - second) / (2 * SQUARE_YARDS));
};

export { createZoneGrid, findGridCorner, findGridPlace, measureSlope };
export type { GridPlace, ZoneGrid };
