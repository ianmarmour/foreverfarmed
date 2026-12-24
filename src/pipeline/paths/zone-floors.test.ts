import { describe, expect, it } from 'vitest';
import { SQUARE_YARDS } from '../client/terrain.ts';
import { createTestZone } from '../testing/zone.ts';
import type { ModelFloors } from './model-floors.ts';
import { KINDS, createZoneFloors, findStand } from './zone-floors.ts';

const level = { height: 0, slope: 0 };
const models: ModelFloors = {
  mouths: new Map([[0, { height: -4, slope: 0.8 }]]),
  floors: new Map([[12, [{ height: 20, slope: 2 }]], [11, [{ height: -30, slope: 0 }, { height: 15, slope: 0 }]]]),
};

describe('createZoneFloors', () => {
  it('knows what each kind of ground is good for', () => {
    const rises = [0, 0.3, 0.8, 1.5];
    const steps = rises.map((_, column) => rises.slice(0, column).reduce((total, rise) => total + rise * SQUARE_YARDS, 0));
    const grid = createTestZone({ rowCount: 1, columnCount: 4, findHeight: (_, column) => steps[column] ?? (steps[3] ?? 0) + 1.5 * SQUARE_YARDS });
    expect([...createZoneFloors(grid).kinds]).toEqual([KINDS.easy, KINDS.easy, KINDS.steep, KINDS.cliff]);
  });

  it('swims in deep water and wades through the rest', () => {
    const { kinds, heights } = createZoneFloors(createTestZone({ rowCount: 1, columnCount: 3, findWater: (_, column) => column * 1.5 }));
    expect([[...kinds], [...heights]]).toEqual([[KINDS.easy, KINDS.easy, KINDS.water], [0, 0, 3]]);
  });

  it('adds the floors of models behind the squares', () => {
    const grid = createTestZone({ rowCount: 4, columnCount: 4, isHole: (row, column) => row === 0 && column < 2 });
    const { kinds, heights, squares, isModel, firstFloors } = createZoneFloors(grid, models);
    expect([kinds[0], heights[0], kinds[1]]).toEqual([KINDS.steep, -4, KINDS.none]);
    expect([[...squares.subarray(16)], [...heights.subarray(16)], [...kinds.subarray(16)]]).toEqual([[11, 11, 12], [-30, 15, 20], [KINDS.easy, KINDS.easy, KINDS.cliff]]);
    expect([firstFloors[11], firstFloors[12], firstFloors[13], firstFloors[16]]).toEqual([16, 18, 19, 19]);
    expect([0, 1, 2, 16].map((floor) => isModel[floor])).toEqual([1, 1, 0, 1]);
  });
});

describe('findStand', () => {
  it('takes the easiest ground close to a herb', () => {
    const isWet = (row: number, column: number): boolean => row < 2 && column < 3;
    const floors = createZoneFloors(createTestZone({ rowCount: 4, columnCount: 4, findWater: (row, column) => (isWet(row, column) ? 5 : Number.NaN) }));
    expect(findStand(floors, { row: 1, column: 1 }, null)).toBe(9);
    expect(findStand(floors, { row: 3, column: 3 }, null)).toBe(15);
    expect(findStand(floors, { row: 0, column: 0 }, null)).toBe(0);
  });

  it('takes the floor of a mine at the height of a vein', () => {
    const grid = createTestZone({ rowCount: 4, columnCount: 4 });
    const floors = createZoneFloors(grid, { mouths: new Map(), floors: new Map([[5, [{ ...level, height: -30 }, { ...level, height: 15 }]]]) });
    expect([-28, 13, 1, 60].map((height) => findStand(floors, { row: 1, column: 2 }, height))).toEqual([16, 17, 6, 6]);
  });

  it('finds nothing where nobody can stand', () => {
    const cliffs = createTestZone({ rowCount: 3, columnCount: 3, findHeight: (row) => row * 3 * SQUARE_YARDS });
    expect(findStand(createZoneFloors(cliffs), { row: 1, column: 1 }, null)).toBeNull();
  });
});
