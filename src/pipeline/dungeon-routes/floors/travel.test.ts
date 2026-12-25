import { describe, expect, it } from 'vitest';
import { TEST_BOX, createArea, createFloor, createWall } from '../../testing/dungeon.ts';
import { createFloorGrid } from './floor-grid.ts';
import { findFloor, findPlace } from './floor-search.ts';
import { WALK_SPEED, findQuickest, traceWay } from './travel.ts';

/** A room with a wall across it that has a gap at both ends. */
const GRID = createFloorGrid([createFloor(createArea(0, 0, 40, 40)), createWall([20.2, 6], [20.2, 30])], TEST_BOX);
const findAt = (x: number, y: number): number => findFloor(GRID, { x, y, z: 0 }, 1) ?? -1;
const [START, END] = [findAt(10, 15), findAt(30, 15)];

describe('findQuickest', () => {
  it('measures a straight walk away from the walls', () => {
    const { seconds } = findQuickest(GRID, { from: START, targets: [findAt(17, 15)], findExtra: () => 0 });
    expect(seconds[findAt(17, 15)]).toBeCloseTo(7 / WALK_SPEED, 1);
    expect(seconds[findAt(39, 39)]).toBe(Infinity);
  });

  it('goes through the closer gap, and through the other one when that costs less', () => {
    const listColumns = (findExtra: (from: number, to: number) => number): readonly number[] =>
      traceWay(findQuickest(GRID, { from: START, targets: [END], findExtra }), START, END).map((floor) => findPlace(GRID, floor).y);
    expect(Math.min(...listColumns(() => 0))).toBeLessThan(6);
    const guard = findAt(20.2, 3);
    expect(Math.max(...listColumns((_, to) => (Math.abs(findPlace(GRID, to).y - 3) < 3 && GRID.squares[to] === GRID.squares[guard] ? 60 : 0)))).toBeLessThan(30);
    expect(Math.max(...listColumns((_, to) => (findPlace(GRID, to).y < 6 ? 60 : 0)))).toBeGreaterThan(30);
  });
});

describe('traceWay', () => {
  it('lists every floor from the first to the last', () => {
    const way = traceWay(findQuickest(GRID, { from: START, targets: [END], findExtra: () => 0 }), START, END);
    expect([way[0], way.at(-1)]).toEqual([START, END]);
    expect(traceWay(findQuickest(GRID, { from: START, targets: [START], findExtra: () => 0 }), START, START)).toEqual([START]);
  });
});
