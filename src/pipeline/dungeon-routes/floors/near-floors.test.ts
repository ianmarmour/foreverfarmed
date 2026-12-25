import { describe, expect, it } from 'vitest';
import { TEST_BOX, createArea, createFloor } from '../../testing/dungeon.ts';
import { createFloorGrid } from './floor-grid.ts';
import { findFloor } from './floor-search.ts';
import { listNearFloors } from './near-floors.ts';

const ROOM = createArea(0, 0, 20, 20);
const GRID = createFloorGrid([createFloor(ROOM), createFloor(ROOM, 6)], TEST_BOX);
const findAt = (height: number): number => findFloor(GRID, { x: 10.2, y: 10.2, z: height }, 1) ?? -1;

describe('listNearFloors', () => {
  it('counts the square yards from the north-west corner of the map', () => {
    const squares = listNearFloors(GRID, [findAt(0)], 1, { north: 20, west: 20 });
    expect(squares).toContainEqual({ east: 9, south: 9, height: 0 });
    expect(squares.every(({ east, south }) => Math.abs(east - 9) <= 1 && Math.abs(south - 9) <= 1)).toBe(true);
  });

  it('keeps two storeys apart', () => {
    const squares = listNearFloors(GRID, [findAt(0), findAt(6)], 1, { north: 20, west: 20 });
    expect(squares.filter(({ east, south }) => east === 9 && south === 9).map(({ height }) => height)).toEqual([0, 6]);
  });
});
