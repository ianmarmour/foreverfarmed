import { describe, expect, it } from 'vitest';
import { TEST_BOX, createArea, createFloor, createWall } from '../../testing/dungeon.ts';
import { DROP_COUNT, type FloorGrid, NEIGHBOR_COUNT, createFloorGrid } from './floor-grid.ts';
import { findFloor } from './floor-search.ts';

const ROOM = createArea(0, 0, 10, 10);

/** Finds a floor that has to be there. */
const getFloor = (grid: FloorGrid, x: number, y: number, height = 0): number => {
  const floor = findFloor(grid, { x, y, z: height }, 0.9);
  if (floor === null) throw new Error(`There is no floor at ${x}, ${y}.`);
  return floor;
};

/** Counts the floors that a floor leads to. */
const countLinks = (links: Int32Array, floor: number, size: number): number => links.subarray(floor * size, (floor + 1) * size).filter((link) => link >= 0).length;

describe('createFloorGrid', () => {
  it('connects a floor to all eight around it, and counts the steps to the edge', () => {
    const grid = createFloorGrid([createFloor(ROOM)], TEST_BOX);
    const [middle, corner] = [getFloor(grid, 5, 5), getFloor(grid, 9.9, 9.9)];
    expect([countLinks(grid.neighbors, middle, NEIGHBOR_COUNT), countLinks(grid.neighbors, corner, NEIGHBOR_COUNT)]).toEqual([8, 3]);
    expect([grid.edgeSteps[middle], grid.edgeSteps[corner], grid.edgeSteps[getFloor(grid, 5, 1.2)]]).toEqual([6, 0, 3]);
  });

  it('has no floor where a character has no room', () => {
    const low = Float32Array.from([0, 0, 1.5, 0, 10, 1.5, 10, 0, 1.5]);
    const grid = createFloorGrid([createFloor(ROOM), low], TEST_BOX);
    expect(findFloor(grid, { x: 2, y: 2, z: 0 }, 0.4)).toBeNull();
    expect(findFloor(grid, { x: 8, y: 8, z: 0 }, 0.4)).not.toBeNull();
  });

  it('keeps floors above each other apart', () => {
    const grid = createFloorGrid([createFloor(ROOM), createFloor(ROOM, 5)], TEST_BOX);
    const [lower, upper] = [getFloor(grid, 5, 5), getFloor(grid, 5, 5, 5)];
    expect([grid.heights[lower], grid.heights[upper], upper - lower]).toEqual([0, 5, 1]);
    expect(countLinks(grid.drops, upper, DROP_COUNT)).toBe(0);
  });

  it('walks up a low step, and only drops down a high one', () => {
    const createStep = (height: number): FloorGrid => createFloorGrid([createFloor(ROOM), createFloor(createArea(10.2, 0, 20, 10), height)], TEST_BOX);
    const [low, high] = [createStep(0.9), createStep(4)];
    expect(countLinks(low.neighbors, getFloor(low, 9.8, 5), NEIGHBOR_COUNT)).toBe(8);
    expect(countLinks(high.neighbors, getFloor(high, 9.8, 5), NEIGHBOR_COUNT)).toBe(5);
    expect(countLinks(high.drops, getFloor(high, 9.8, 5), DROP_COUNT)).toBe(0);
    expect(high.drops.subarray(getFloor(high, 10.4, 5, 4) * DROP_COUNT)[1]).toBe(getFloor(high, 9.8, 5));
    expect(countLinks(createStep(7).drops, getFloor(createStep(7), 10.4, 5, 7), DROP_COUNT)).toBe(0);
  });

  it('separates what a wall stands between', () => {
    const grid = createFloorGrid([createFloor(ROOM), createWall([5.2, 0], [5.2, 10])], TEST_BOX);
    expect(findFloor(grid, { x: 5.2, y: 5, z: 0 }, 0.2)).toBeNull();
    expect(countLinks(grid.neighbors, getFloor(grid, 4.7, 5), NEIGHBOR_COUNT)).toBe(5);
  });
});
