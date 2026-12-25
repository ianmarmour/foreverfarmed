import { describe, expect, it } from 'vitest';
import { createDungeon, createMob } from '../../../tst/samples.ts';
import { createMobSpawn } from '../dungeons/samples.ts';
import type { MobSpawn } from '../dungeons/places/spawn-file.ts';
import { createWorld } from '../testing/sources.ts';
import { type DungeonDescription, type RouteSources, describeDungeon } from './description.ts';
import { createRouteKey, readSavedRoutes, saveRoute } from './saved-routes.ts';
import { useTestPipeline } from '../testing/server.ts';

const context = useTestPipeline();
/** Rhahkzor, Sneed and his shredder, and mobs without a meaning of their own. */
const [RHAHKZOR, SNEED, SHREDDER, MINER, RARE] = [644, 643, 642, 1, 2];
const NAME = 'The Deadmines';

const describeTest = (spawns: readonly MobSpawn[], changes: Partial<RouteSources> = {}): DungeonDescription => {
  const mobs = [[RHAHKZOR, 1], [SNEED, 1], [SHREDDER, 1], [MINER, 3], [RARE, 0.2]].map(([mobId = 0, count = 0]) => ({ mobId, count }));
  const sources: RouteSources = {
    dungeons: { [NAME]: createDungeon({ levels: { low: 17, high: 21 }, mobs, bossIds: [RHAHKZOR, SNEED, SHREDDER, RARE] }) },
    spawns: { trashFactor: 5, runs: { [NAME]: { mapId: 36, place: NAME, calmIds: [MINER], mobs: spawns, objects: [] } } },
    corpses: new Map([[RHAHKZOR, 1000], [SNEED, 900], [SHREDDER, 100]]),
    mobs: new Map([[MINER, createMob({ id: MINER, levels: { low: 18, high: 19 }, health: null })], [RHAHKZOR, createMob({ id: RHAHKZOR, rank: 'elite', health: 5000 })]]),
    world: createWorld(),
    findMobName: () => 'Mob',
    readGuide: () => ({ level: 17, bossIds: [SNEED], quests: [] }),
    ...changes,
  };
  return describeDungeon(NAME, [0, 0, 0], sources);
};

const SPAWNS = [createMobSpawn(RHAHKZOR, 10), createMobSpawn(SHREDDER, 50), createMobSpawn(MINER, 20), createMobSpawn(RARE, 30, { count: 0.5 }), createMobSpawn(RARE, 40, { count: 0.5 })];

describe('describeDungeon', () => {
  it('goes for the bosses that groups kill in most runs', () => {
    const { plan } = describeTest(SPAWNS);
    expect([...plan.mobs].map(([mobId, { role }]) => [mobId, role])).toEqual([[RHAHKZOR, 'goal'], [SHREDDER, 'option'], [MINER, 'trash'], [RARE, 'otherBoss'], [SNEED, 'goal']]);
  });

  it('knows how strong each mob is', () => {
    const { mobs, level } = describeTest(SPAWNS).plan;
    expect(level).toBe(21);
    expect(mobs.get(RHAHKZOR)).toMatchObject({ health: 5000, isWeak: false, isCalm: false });
    expect(mobs.get(MINER)).toMatchObject({ level: 19, health: 838, isWeak: true, isCalm: true, usualKills: 1 });
    expect(mobs.get(SHREDDER)).toMatchObject({ level: 21, health: 922, isWeak: false });
  });

  it('puts scripted mobs where they come, and counts a boss as often as it is there', () => {
    const { plan, unplaced } = describeTest(SPAWNS);
    expect(plan.scripted).toMatchObject([{ mobId: SNEED, x: 50, count: 1 }]);
    expect(plan.spawns.filter(({ mobId }) => mobId === RARE).map(({ count }) => count)).toEqual([0.1, 0.1]);
    expect(unplaced).toEqual([]);
    expect(describeTest([createMobSpawn(MINER, 20)]).unplaced.map(({ mobId }) => mobId)).toEqual([RHAHKZOR, SNEED, SHREDDER, RARE]);
  });

  it('says when a dungeon is unknown', () => {
    expect(() => describeTest([], { dungeons: {} })).toThrow('Nothing is known about The Deadmines.');
  });
});

describe('createRouteKey', () => {
  it('changes only when something that the route depends on does', () => {
    const key = createRouteKey(describeTest(SPAWNS));
    expect(key).toBe('bcde8305a9f915fa');
    expect(createRouteKey(describeTest(SPAWNS, { findMobName: () => 'Another name' }))).toBe(key);
    expect(createRouteKey(describeTest(SPAWNS.slice(1)))).not.toBe(key);
  });
});

describe('saveRoute', () => {
  it('keeps the other routes', () => {
    saveRoute('Uldaman', { build: '1', key: 'first', inputs: ['file:1=a'] }, context);
    saveRoute(NAME, { build: '2', key: 'second', inputs: [] }, context);
    expect(readSavedRoutes(context)).toEqual({ Uldaman: { build: '1', key: 'first', inputs: ['file:1=a'] }, [NAME]: { build: '2', key: 'second', inputs: [] } });
  });
});
