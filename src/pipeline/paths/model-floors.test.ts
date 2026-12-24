import { describe, expect, it } from 'vitest';
import { SQUARE_YARDS } from '../client/terrain.ts';
import { createModelFloor, createTestZone } from '../testing/zone.ts';
import { findModelFloors } from './model-floors.ts';

/** Ten by ten level squares, with a hole at the first one. */
const grid = createTestZone({ rowCount: 10, columnCount: 10, isHole: (row, column) => row === 0 && column === 0 });

describe('findModelFloors', () => {
  it('keeps the floors above and below the ground', () => {
    const { floors, mouths } = findModelFloors(grid, [createModelFloor([2, 3, 4, 5], 12), createModelFloor([2, 3, 3, 4], -20)]);
    expect([...floors].map(([square, all]) => [square, all.map(({ height }) => Math.round(height))]).toSorted()).toEqual([[23, [-20, 12]], [24, [12]], [33, [12]], [34, [12]]]);
    expect(mouths.size).toBe(0);
  });

  it('takes a floor close to the ground for the ground', () => {
    expect(findModelFloors(grid, [createModelFloor([2, 3, 4, 5], 2)]).floors.size).toBe(0);
  });

  it('puts the closest floor into a hole, and keeps the others', () => {
    const { floors, mouths } = findModelFloors(grid, [createModelFloor([0, 0, 1, 1], -6), createModelFloor([0, 0, 1, 1], -3), createModelFloor([0, 0, 1, 1], 30)]);
    expect(mouths.get(0)?.height).toBe(-3);
    expect(floors.get(0)?.map(({ height }) => height)).toEqual([-6, 30]);
    expect(findModelFloors(grid, [createModelFloor([0, 0, 1, 1], -9)]).mouths.size).toBe(0);
  });

  it('joins heights that are close to each other, and leaves out walls and ceilings', () => {
    const joined = findModelFloors(grid, [createModelFloor([5, 5, 6, 6], 10), createModelFloor([5, 5, 6, 6], 11)]);
    expect(joined.floors.get(55)).toEqual([{ height: 11, slope: 0 }]);
    const ceiling = Float32Array.from([-30, -30, 9, -10, -10, 9, -10, -30, 9]);
    const wall = Float32Array.from([-30, -30, 9, -10, -30, 9, -10, -29, 30]);
    expect(findModelFloors(grid, [ceiling, wall]).floors.size).toBe(0);
  });

  it('knows how steep a floor is', () => {
    const ramp = Float32Array.from([-9, -9, 10, 0, -9, 14.5, 0, 0, 14.5].map((squares) => squares * SQUARE_YARDS));
    const slopes = [...findModelFloors(grid, [ramp]).floors.values()].flat().map(({ slope }) => slope);
    expect(Math.max(...slopes)).toBeCloseTo(0.5);
    expect(Math.min(...slopes)).toBeCloseTo(0.5);
  });
});
