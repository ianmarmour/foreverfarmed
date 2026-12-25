import { describe, expect, it } from 'vitest';
import { TEST_BOX, createArea, createFloor } from '../../testing/dungeon.ts';
import { type FloorGrid, createFloorGrid } from './floor-grid.ts';
import { findFloor, findReachable } from './floor-search.ts';
import { addJump, addJumpsTo, closeDoor } from './ledges.ts';

/** Two rooms with a gap of 3 yards between them. The second one is lower by some yards. */
const createRooms = (drop: number): FloorGrid => createFloorGrid([createFloor(createArea(0, 0, 10, 10)), createFloor(createArea(13, 0, 23, 10), -drop)], TEST_BOX);
const findAt = (grid: FloorGrid, x: number, height = 0): number => findFloor(grid, { x, y: 5, z: height }, 1) ?? -1;

describe('closeDoor', () => {
  it('cuts off what is behind it', () => {
    const grid = createFloorGrid([createFloor(createArea(0, 0, 40, 6))], TEST_BOX);
    const [start, end] = [findAt(grid, 2), findAt(grid, 38)];
    expect(findReachable(grid, start)[end]).toBe(1);
    closeDoor(grid, { place: { x: 20, y: 3, z: 0 }, yards: 5 });
    expect(findReachable(grid, start)[end]).toBe(0);
  });
});

describe('addJump', () => {
  it('leads from one place to another, but not back', () => {
    const grid = createRooms(0);
    addJump(grid, { from: { x: 5, y: 5, z: 0 }, to: { x: 18, y: 5, z: 0 } });
    expect(findReachable(grid, findAt(grid, 5))[findAt(grid, 18)]).toBe(1);
    expect(findReachable(grid, findAt(grid, 18))[findAt(grid, 5)]).toBe(0);
  });
});

describe('addJumpsTo', () => {
  it('jumps over a gap and back', () => {
    const grid = createRooms(1);
    const [door, boss] = [findAt(grid, 5), findAt(grid, 18, -1)];
    expect(addJumpsTo(grid, door, boss)).toBe(true);
    expect([findReachable(grid, door)[boss], findReachable(grid, boss)[door]]).toEqual([1, 1]);
  });

  it('jumps down to a room without a way back', () => {
    const grid = createRooms(15);
    const [door, boss] = [findAt(grid, 5), findAt(grid, 18, -15)];
    expect(addJumpsTo(grid, door, boss)).toBe(true);
    expect([findReachable(grid, door)[boss], findReachable(grid, boss)[door]]).toEqual([1, 0]);
  });

  it('says when a room is too far down', () => {
    const grid = createRooms(30);
    expect(addJumpsTo(grid, findAt(grid, 5), findAt(grid, 18, -30))).toBe(false);
  });
});
