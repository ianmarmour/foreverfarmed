import { describe, expect, it } from 'vitest';
import type { MobSpawn } from '../../dungeons/places/spawn-file.ts';
import { createArea, createFloor, createPlan, createSpawn } from '../../testing/dungeon.ts';
import { findFloor } from '../floors/floor-search.ts';
import { type Layout, createLayout } from './layout.ts';
import { createFightCost, createLegTable } from './legs.ts';
import { createPacks } from '../packs/packs.ts';
import { type Sight, createSight } from '../packs/sight.ts';

const TRASH = 1;
const FLOOR = createFloor(createArea(-20, -5, 80, 5));

/** Lays out a hall with some mobs in it. */
const createHall = (spawns: readonly MobSpawn[]): { readonly layout: Layout; readonly sight: Sight; readonly findAt: (x: number) => number } => {
  const plan = createPlan({ [TRASH]: { level: 5 } }, { spawns });
  const layout = createLayout(plan, [FLOOR]);
  return { layout, sight: createSight(plan, layout, createPacks(plan, layout)), findAt: (x) => findFloor(layout.grid, { x, y: 0, z: 0 }, 1) ?? -1 };
};

describe('createFightCost', () => {
  it('charges a fight once, and nothing for the dead', () => {
    const { sight, findAt } = createHall([createSpawn(TRASH, 30, 0)]);
    const findCost = createFightCost(sight, [25], new Set());
    expect([findCost(findAt(5), findAt(28)), findCost(findAt(28), findAt(30)), findCost(findAt(30), findAt(5))]).toEqual([25, 0, 0]);
    expect(createFightCost(sight, [25], new Set([0]))(findAt(5), findAt(28))).toBe(0);
  });
});

describe('createLegTable', () => {
  it('knows the walk, the packs, and the ground of each leg', () => {
    const { layout, sight, findAt } = createHall([createSpawn(TRASH, 30, 0), createSpawn(TRASH, 70, 0)]);
    const { legs, patchCount } = createLegTable(layout, sight, [20, 20], [layout.door, findAt(10), findAt(50)]);
    const leg = legs.get(layout.door)?.get(findAt(50));
    expect(leg?.packs).toEqual([0]);
    expect(leg?.walkSeconds).toBeCloseTo(50 / 7, 0);
    expect(leg?.patches.reduce((yards, patch) => yards + patch.yards, 0)).toBeCloseTo(50, 0);
    expect(patchCount).toBeGreaterThan(5);
    expect(legs.get(layout.door)?.get(findAt(10))?.packs).toEqual([]);
    expect(legs.get(findAt(50))?.get(findAt(50))).toEqual({ walkSeconds: 0, packs: [], patches: [] });
  });
});
