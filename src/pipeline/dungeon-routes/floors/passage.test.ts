import { describe, expect, it } from 'vitest';
import { TEST_BOX, createArea, createFloor, createWall } from '../../testing/dungeon.ts';
import { createFloorGrid } from './floor-grid.ts';
import { findFloor, findPlace } from './floor-search.ts';
import { type Toll, listStraight, measureWallYards, smoothLeg, straightenLeg } from './passage.ts';
import { findQuickest, traceWay } from './travel.ts';

/** A room with a wall from the east that ends in the middle. */
const GRID = createFloorGrid([createFloor(createArea(0, 0, 40, 40)), createWall([20.2, 0], [20.2, 20])], TEST_BOX);
const FREE: Toll = { findShare: () => 0, findExtra: () => 0 };
const findAt = (x: number, y: number): number => findFloor(GRID, { x, y, z: 0 }, 1) ?? -1;
const findWay = (from: number, to: number): readonly number[] => traceWay(findQuickest(GRID, { from, targets: [to], findExtra: () => 0 }), from, to);

describe('measureWallYards', () => {
  it('measures the yards to the closest wall or edge, up to 10', () => {
    const yards = measureWallYards(GRID);
    expect([findAt(20.7, 10), findAt(24, 10), findAt(5, 20)].map((floor) => Math.round(yards[floor] ?? 0))).toEqual([0, 3, 5]);
    expect(yards[findAt(30, 28)]).toBe(10);
  });
});

describe('listStraight', () => {
  it('lists the floors between two others, unless something is between them', () => {
    const floors = listStraight(GRID, findAt(5, 5), findAt(15, 10));
    expect([floors?.length, floors?.at(-1)]).toEqual([20, findAt(15, 10)]);
    expect(listStraight(GRID, findAt(10, 10), findAt(30, 10))).toBeNull();
    expect(listStraight(GRID, findAt(5, 5), findAt(5, 5))).toEqual([]);
  });
});

describe('straightenLeg', () => {
  it('goes straight where nothing is in the way', () => {
    const [from, to] = [findAt(3, 3), findAt(18, 11)];
    expect(straightenLeg(GRID, findWay(from, to), FREE)).toEqual([from, ...(listStraight(GRID, from, to) ?? [])]);
  });

  it('keeps going around what a straight line would cost more for', () => {
    const [from, to] = [findAt(5, 30), findAt(5, 10)];
    const detour = [...findWay(from, findAt(12, 20)), ...findWay(findAt(12, 20), to).slice(1)];
    const isGuarded = (floor: number): boolean => findPlace(GRID, floor).x < 9 && Math.abs(findPlace(GRID, floor).y - 20) < 3;
    const leg = straightenLeg(GRID, detour, { findShare: (floor) => (isGuarded(floor) ? 50 : 0), findExtra: () => 0 });
    expect([leg[0], leg.at(-1)]).toEqual([from, to]);
    expect(leg.some(isGuarded)).toBe(false);
  });
});

describe('smoothLeg', () => {
  it('rounds the corners and keeps the ends', () => {
    const [from, to] = [findAt(10, 10), findAt(30, 10)];
    const leg = findWay(from, to);
    const line = smoothLeg(GRID, leg, measureWallYards(GRID));
    expect([line.length, line[0], line.at(-1)]).toEqual([leg.length, findPlace(GRID, from), findPlace(GRID, to)]);
    const measure = (places: readonly { readonly x: number; readonly y: number }[]): number =>
      places.reduce((yards, place, index) => yards + Math.hypot(place.x - (places[index - 1] ?? place).x, place.y - (places[index - 1] ?? place).y), 0);
    expect(measure(line)).toBeLessThan(measure(leg.map((floor) => findPlace(GRID, floor))));
  });
});
