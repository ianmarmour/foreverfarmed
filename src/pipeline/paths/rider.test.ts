import { describe, expect, it } from 'vitest';
import { SQUARE_YARDS } from '../client/terrain.ts';
import { createAttacker, createTestZone } from '../testing/zone.ts';
import { measureMobCost } from './mob-cost.ts';
import type { ModelFloors } from './model-floors.ts';
import { type Ride, type RideCost, createRider } from './rider.ts';
import { createZoneFloors } from './zone-floors.ts';
import type { ZoneGrid } from './zone-grid.ts';

/** Rides from one floor to another. */
const rideTo = (grid: ZoneGrid, from: number, to: number, { deepestFall = 0, models }: { readonly deepestFall?: number; readonly models?: ModelFloors } = {}): Ride & { readonly cost: RideCost | undefined } => {
  const ride = createRider(createZoneFloors(grid, models), measureMobCost(grid, []))({ from, targets: new Set([to]), deepestFall });
  return { ...ride, cost: ride.costs.get(to) };
};

/** A strip of ground, seven squares wide, whose height changes evenly between the corners from west to east. */
const createStrip = (heights: readonly number[], findWater?: (row: number, column: number) => number): ZoneGrid => {
  const findHeight = (_: number, column: number): number => ((heights[Math.floor(column)] ?? 0) + (heights[Math.ceil(column)] ?? 0)) / 2;
  return createTestZone({ rowCount: 7, columnCount: heights.length - 1, findHeight, ...(findWater ? { findWater } : {}) });
};

/** Flat ground that ends at a cliff, and goes on some yards lower. */
const createCliff = (drop: number): ZoneGrid => createStrip([0, 0, 0, 0, 0, -drop, -drop, -drop, -drop, -drop, -drop]);
const [HIGH, LOW] = [3 * 10 + 1, 3 * 10 + 8];

describe('createRider', () => {
  it('rides straight over flat ground, up to 600 yards', () => {
    const flat = createTestZone({ rowCount: 10, columnCount: 200 });
    expect(rideTo(flat, 1005, 1025).cost?.rideYards).toBeCloseTo(20 * SQUARE_YARDS, 3);
    expect(rideTo(flat, 1005, 1190).cost).toBeUndefined();
  });

  it('climbs what a mount can, and nothing steeper', () => {
    const createRamp = (rise: number): ZoneGrid => createTestZone({ rowCount: 7, columnCount: 10, findHeight: (_, column) => column * rise * SQUARE_YARDS });
    expect([0.9, 1.1].map((rise) => rideTo(createRamp(rise), HIGH, LOW).cost !== undefined)).toEqual([true, false]);
  });

  it('drops down a cliff when the fall is allowed, and never climbs back', () => {
    const cliff = createCliff(30);
    expect(rideTo(cliff, HIGH, LOW).cost).toBeUndefined();
    expect(rideTo(cliff, HIGH, LOW, { deepestFall: 42 }).cost).toBeDefined();
    expect(rideTo(cliff, LOW, HIGH, { deepestFall: 42 }).cost).toBeUndefined();
    expect(rideTo(createCliff(50), HIGH, LOW, { deepestFall: 42 }).cost).toBeUndefined();
  });

  it('swims, and falls into deep water from any height', () => {
    const river = createStrip([0, 0, 0, -3, -6, -6, -6, -3, 0, 0, 0], (_, column) => (column > 2 && column < 7 ? 0 : Number.NaN));
    expect(rideTo(river, HIGH, LOW).cost?.swimYards).toBeCloseTo(3 * SQUARE_YARDS, 3);
    const lake = createStrip([0, 0, 0, 0, 0, -99, -99, -99, -99, -99, -99], (_, column) => (column > 3 ? -40 : Number.NaN));
    expect(rideTo(lake, HIGH, LOW).cost).toBeDefined();
  });
});

describe('createRider with mobs and models', () => {
  it('goes around a mob when that is quicker', () => {
    const grid = createTestZone({ rowCount: 40, columnCount: 40 });
    const ride = createRider(createZoneFloors(grid), measureMobCost(grid, [createAttacker(50, 50, { level: 50 })]));
    const around = ride({ from: 20 * 40 + 8, targets: new Set([20 * 40 + 32]), deepestFall: 0 }).costs.get(20 * 40 + 32);
    expect(around?.rideYards).toBeGreaterThan(24 * SQUARE_YARDS + 1);
    expect(around?.mobSeconds).toBeLessThan(2);
    const beside = ride({ from: 20 * 40 + 8, targets: new Set([20 * 40 + 20]), deepestFall: 0 }).costs.get(20 * 40 + 20);
    expect(beside?.mobHealth).toBeGreaterThan(1000);
  });

  it('gets into a cave only through its mouth', () => {
    const grid = createTestZone({ rowCount: 7, columnCount: 10, isHole: (row, column) => row === 3 && column === 4 });
    const floor = (height: number) => ({ height, slope: 0 });
    const cave = new Map([5, 6, 7].map((column) => [3 * 10 + column, [floor(-5)]]));
    const [inside, ground] = [70 + 2, 3 * 10 + 7];
    const withMouth: ModelFloors = { mouths: new Map([[34, floor(-2)]]), floors: cave };
    expect(rideTo(grid, HIGH, inside, { models: withMouth }).cost?.rideYards).toBeCloseTo(6 * SQUARE_YARDS, 0);
    expect(rideTo(grid, HIGH, inside, { models: { mouths: new Map(), floors: cave } }).cost).toBeUndefined();
    expect(rideTo(grid, HIGH, ground, { models: withMouth }).previous[ground]).toBeLessThan(70);
  });

  it('starts every trip from scratch', () => {
    const grid = createTestZone({ rowCount: 10, columnCount: 20 });
    const ride = createRider(createZoneFloors(grid), measureMobCost(grid, []));
    const measure = (from: number, to: number): number | undefined => ride({ from, targets: new Set([to]), deepestFall: 0 }).costs.get(to)?.rideYards;
    expect([measure(105, 110), measure(110, 105), measure(105, 110)].map((yards) => Math.round((yards ?? 0) / SQUARE_YARDS))).toEqual([5, 5, 5]);
  });
});
