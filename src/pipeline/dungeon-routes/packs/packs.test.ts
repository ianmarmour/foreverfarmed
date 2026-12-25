import { describe, expect, it } from 'vitest';
import type { MobSpawn } from '../../dungeons/places/spawn-file.ts';
import { createArea, createFloor, createPlan, createSpawn } from '../../testing/dungeon.ts';
import { createLayout } from '../route/layout.ts';
import { createPacks, findBoss, findPacks, measureFight } from './packs.ts';
import type { RoutePlan } from '../plan.ts';

const [TRASH, OPTION, GOAL] = [1, 2, 3];
const MOBS = { [TRASH]: {}, [OPTION]: { role: 'option' }, [GOAL]: { role: 'goal' } } as const;
const FLOOR = createFloor(createArea(-5, -20, 60, 20));

const listPacks = (plan: RoutePlan): readonly (readonly MobSpawn[])[] => createPacks(plan, createLayout(plan, [FLOOR])).map(({ mobs }) => mobs.map(({ spawn }) => spawn));

describe('createPacks', () => {
  it('puts mobs together that are close to each other, also through others', () => {
    const spawns = [createSpawn(TRASH, 10, 0), createSpawn(TRASH, 40, 0), createSpawn(TRASH, 24, 0), createSpawn(TRASH, 17, 0)];
    expect(listPacks(createPlan(MOBS, { spawns }))).toEqual([[spawns[0], spawns[2], spawns[3]], [spawns[1]]]);
  });

  it('keeps patrols and what scripts bring apart', () => {
    const roams = [10, 0, 0, 30, 0, 0];
    const spawns = [createSpawn(TRASH, 10, 0), createSpawn(TRASH, 11, 0, { roams }), createSpawn(TRASH, 12, 0, { roams })];
    const scripted = [createSpawn(TRASH, 10, 2), createSpawn(TRASH, 10, 3)];
    const plan = createPlan(MOBS, { spawns, scripted });
    expect(listPacks(plan).map((pack) => pack.length)).toEqual([1, 2, 1, 1]);
    expect(createPacks(plan, createLayout(plan, [FLOOR])).map(({ isScripted }) => isScripted)).toEqual([false, false, true, true]);
  });

  it('stands where its boss does', () => {
    const plan = createPlan(MOBS, { spawns: [createSpawn(TRASH, 10, 0), createSpawn(GOAL, 14, 0)] });
    const layout = createLayout(plan, [FLOOR]);
    const packs = createPacks(plan, layout);
    expect(packs).toMatchObject([{ bossId: GOAL, floor: layout.spawns[1]?.floor }]);
    expect([...findPacks(packs).values()]).toEqual([0, 0]);
  });
});

describe('findBoss', () => {
  it('prefers the boss that the group goes for', () => {
    const plan = createPlan(MOBS);
    const createMobs = (mobIds: readonly number[]) => mobIds.map((mobId) => ({ spawn: createSpawn(mobId, 0, 0), count: 1 }));
    expect([[TRASH, OPTION, GOAL], [TRASH, OPTION], [TRASH]].map((mobIds) => findBoss(plan, createMobs(mobIds)))).toEqual([GOAL, OPTION, null]);
  });
});

describe('measureFight', () => {
  it('adds up the damage, the drinking, the corpses, and the start', () => {
    const plan = createPlan({ [TRASH]: { health: 4800 } });
    expect(measureFight(plan, [{ spawn: createSpawn(TRASH, 0, 0), count: 2 }])).toBe(8 * 1.25 + 2 * 1.5 + 3);
    expect(measureFight(plan, [])).toBe(0);
  });
});
