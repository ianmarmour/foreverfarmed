import { describe, expect, it } from 'vitest';
import { TEST_BOX, createArea, createFloor, createWall } from '../../testing/dungeon.ts';
import { cutSurfaces } from './surfaces.ts';

/** A grid of two yards by two yards, with squares of half a yard. */
const FRAME = { north: 2, west: 2, rowCount: 4, columnCount: 4 };

describe('cutSurfaces', () => {
  it('cuts a floor into every square under it', () => {
    const { count, squares, bottoms, tops, isWalkable } = cutSurfaces([createFloor(createArea(0, 0, 2, 2), 7)], TEST_BOX, FRAME);
    expect(new Set(squares.subarray(0, count)).size).toBe(16);
    expect([...new Set([...bottoms.subarray(0, count), ...tops.subarray(0, count)])]).toEqual([7]);
    expect(isWalkable.subarray(0, count).every((value) => value === 1)).toBe(true);
  });

  it('counts rows from the north and columns from the west', () => {
    const { count, squares } = cutSurfaces([createFloor(createArea(1.6, 0.1, 1.9, 0.4))], TEST_BOX, FRAME);
    expect([...new Set(squares.subarray(0, count))]).toEqual([3]);
  });

  it('lets nobody stand on walls, steep slopes, and ceilings', () => {
    const slope = Float32Array.from([0, 0, 0, 1, 0, 2, 1, 1, 2]);
    const ceiling = Float32Array.from([0, 0, 3, 0, 1, 3, 1, 0, 3]);
    const { count, isWalkable } = cutSurfaces([createWall([1.1, 0], [1.1, 2]), slope, ceiling], TEST_BOX, FRAME);
    expect(count).toBeGreaterThan(0);
    expect(isWalkable.subarray(0, count).every((value) => value === 0)).toBe(true);
  });

  it('skips what is outside the box, and triangles without a surface', () => {
    const line = Float32Array.from([0, 0, 0, 1, 1, 0, 2, 2, 0]);
    expect(cutSurfaces([createFloor(createArea(0, 0, 2, 2), 90), line], TEST_BOX, FRAME).count).toBe(0);
  });
});
