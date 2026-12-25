import { describe, expect, it } from 'vitest';
import { TEST_BOX, createArea, createFloor, createWall } from '../../testing/dungeon.ts';
import { createFloorGrid } from './floor-grid.ts';
import { findFloor, findPlace, findReachable, listNearby, listVisible, markWalkable, measureWalks } from './floor-search.ts';

/** A room of 20 by 20 yards with a wall across it that has a gap in the west, and a ledge to the north that is 4 yards higher. */
const GRID = createFloorGrid([createFloor(createArea(0, 0, 20, 20)), createWall([10.2, 0], [10.2, 15]), createFloor(createArea(20, 0, 30, 20), 4)], TEST_BOX);
const findAt = (x: number, y: number, height = 0): number => findFloor(GRID, { x, y, z: height }, 1) ?? -1;
const [START, BEHIND, LEDGE] = [findAt(5, 5), findAt(15, 5), findAt(25, 5, 4)];

describe('findFloor', () => {
  it('finds the closest floor within reach', () => {
    expect(findPlace(GRID, START)).toEqual({ x: 4.75, y: 4.75, z: 0 });
    expect(findFloor(GRID, { x: 5, y: 5, z: 3 }, 4)).toBeNull();
    expect(findFloor(GRID, { x: -2, y: 5, z: 0 }, 1)).toBeNull();
  });

  it('looks only among the floors that are marked', () => {
    const marks = new Uint8Array(GRID.squares.length);
    marks[BEHIND] = 1;
    expect(findFloor(GRID, { x: 14, y: 5, z: 0 }, 3, marks)).toBe(BEHIND);
  });
});

describe('findReachable', () => {
  it('drops down, and never climbs up', () => {
    expect([START, BEHIND, LEDGE].map((floor) => findReachable(GRID, START)[floor])).toEqual([1, 1, 0]);
    expect(findReachable(GRID, LEDGE)[START]).toBe(1);
  });
});

describe('markWalkable', () => {
  it('marks what can be walked to and back', () => {
    const marks = new Uint8Array(GRID.squares.length);
    markWalkable(GRID, LEDGE, marks);
    expect([marks[LEDGE], marks[START]]).toEqual([1, 0]);
  });
});

describe('measureWalks', () => {
  it('measures the yards around a wall, up to a limit', () => {
    const far = measureWalks(GRID, [START], 100);
    expect(far[BEHIND]).toBeGreaterThan(30);
    expect(far[findAt(8, 5)]).toBe(3);
    expect(measureWalks(GRID, [START], 10)[BEHIND]).toBe(Infinity);
  });
});

describe('listNearby', () => {
  it('lists the floors within some yards on foot', () => {
    expect(listNearby(GRID, START, 0.5)).toHaveLength(5);
    expect(listNearby(GRID, findAt(9, 5), 5)).not.toContain(findAt(12, 5));
  });
});

describe('listVisible', () => {
  it('sees nothing through a wall, and nobody on another storey', () => {
    const visible = new Set(listVisible(GRID, START, 18));
    expect([findAt(8, 5), BEHIND, findAt(5, 15)].map((floor) => visible.has(floor))).toEqual([true, false, true]);
    expect(listVisible(GRID, findAt(18, 5), 8)).toContain(findAt(22, 5, 4));
  });
});
