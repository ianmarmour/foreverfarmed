import { describe, expect, it } from 'vitest';
import { createArea, createFloor, createPlan, createSpawn } from '../../testing/dungeon.ts';
import { createLayout } from './layout.ts';
import { createPacks } from '../packs/packs.ts';
import type { RoutePlan } from '../plan.ts';
import { type Stops, createStops } from './stops.ts';

const [FIRST, LAST, OPTION, KEEPER] = [1, 2, 3, 4];
const MOBS = { [FIRST]: { role: 'option' }, [LAST]: { role: 'goal', afterId: FIRST }, [OPTION]: { role: 'option' }, [KEEPER]: {} } as const;
const FLOOR = createFloor(createArea(-5, -20, 200, 20));

const listStops = (changes: Partial<RoutePlan>): Stops => {
  const plan = createPlan(MOBS, changes);
  const layout = createLayout(plan, [FLOOR]);
  return createStops({ plan, layout, packs: createPacks(plan, layout), bossOrder: new Map([[FIRST, 1], [LAST, 2]]) });
};

describe('createStops', () => {
  it('needs the goals and what has to be dead before them', () => {
    const { bosses, options } = listStops({ spawns: [createSpawn(LAST, 50, 0), createSpawn(FIRST, 100, 0), createSpawn(OPTION, 150, 0)] });
    expect(bosses.map(({ bossId, order }) => [bossId, order])).toEqual([[LAST, 2], [FIRST, null]]);
    expect(options.map(({ bossId }) => bossId)).toEqual([OPTION]);
  });

  it('knows every place where a boss can be', () => {
    const spawns = [createSpawn(LAST, 50, 0, { count: 0.5 }), createSpawn(LAST, 150, 0, { count: 0.5 })];
    expect(listStops({ spawns }).bosses.map(({ spots }) => spots.map(({ pack, place }) => [pack, place.x]))).toEqual([[[0, 50], [1, 150]]]);
  });

  it('goes to all spawns of a gate, or to as many as it needs', () => {
    const keepers = [20, 60, 100].map((x) => createSpawn(KEEPER, x, 0));
    const listGates = (needed: number | null, spawns = [...keepers, createSpawn(LAST, 150, 0)]) => listStops({ spawns, gates: [{ bossId: LAST, needed, spawns: keepers }] }).gates;
    expect(listGates(null).map(({ spots, gatedBossId }) => [spots.length, gatedBossId])).toEqual([[1, LAST], [1, LAST], [1, LAST]]);
    expect(listGates(2).map(({ spots }) => spots.length)).toEqual([3, 3]);
    expect(listGates(null, keepers)).toEqual([]);
  });

  it('leaves out a quest without a floor', () => {
    const { options } = listStops({ spawns: [createSpawn(LAST, 50, 0)], questPlaces: [[{ x: 20, y: 90, z: 0 }], [{ x: 20, y: 5, z: 0 }]] });
    expect(options).toMatchObject([{ quest: 1, spots: [{ pack: null }] }]);
  });
});
