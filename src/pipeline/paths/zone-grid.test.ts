import { describe, expect, it } from 'vitest';
import { countTo } from '../requests/batch.ts';
import { SQUARE_YARDS, type TerrainBlock } from '../client/terrain.ts';
import { createZoneGrid, findGridPlace, measureSlope } from './zone-grid.ts';

/** A block of ground that rises by a yard with each square to the south. */
const createBlock = (changes: Partial<TerrainBlock> = {}): TerrainBlock => ({
  x: 0,
  y: 0,
  heights: Float32Array.from(countTo(145), (index) => Math.floor(index / 17) + (index % 17 > 8 ? 0.5 : 0)),
  isHole: Uint8Array.from(countTo(64), (square) => Number(square === 9)),
  water: Float32Array.from(countTo(64), (square) => (square === 10 ? 7 : Number.NaN)),
  ...changes,
});
/** A zone of 10 by 10 squares, whose corner is one square north and west of the block. */
const BOX = [-9 * SQUARE_YARDS, -9 * SQUARE_YARDS, SQUARE_YARDS, SQUARE_YARDS] as const;
const grid = createZoneGrid(BOX, [createBlock()]);

describe('createZoneGrid', () => {
  it('puts a block where it is in the world', () => {
    expect([grid.rowCount, grid.columnCount]).toEqual([10, 10]);
    expect([0, 11, 88, 99].map((square) => grid.isKnown[square])).toEqual([0, 1, 1, 0]);
    expect([grid.middles[11], grid.middles[21], grid.corners[2 * 11 + 1]]).toEqual([0.5, 1.5, 1]);
  });

  it('knows the holes and the water', () => {
    expect([...grid.isHole.keys()].filter((square) => grid.isHole[square] === 1)).toEqual([22]);
    expect([...grid.water.entries()].filter(([, height]) => !Number.isNaN(height))).toEqual([[23, 7]]);
  });

  it('cuts off what is outside the zone', () => {
    const cut = createZoneGrid([-2 * SQUARE_YARDS, -2 * SQUARE_YARDS, 0, 0], [createBlock({ water: null }), createBlock({ x: 900 })]);
    expect([...cut.middles]).toEqual([0.5, 0.5, 1.5, 1.5]);
  });
});

describe('findGridPlace', () => {
  it('turns percent of the map into rows and columns', () => {
    expect(findGridPlace(grid, { x: 25, y: 50 })).toEqual({ row: 5, column: 2.5 });
  });
});

describe('measureSlope', () => {
  it('measures yards up for each yard to the side', () => {
    expect(measureSlope(grid, 34)).toBeCloseTo(1 / SQUARE_YARDS);
  });
});
