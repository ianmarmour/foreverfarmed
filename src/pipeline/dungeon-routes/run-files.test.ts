import { describe, expect, it } from 'vitest';
import { createDrop, createDungeon, createLootPool, createLootableObject } from '../../../tst/samples.ts';
import { combineLoot, estimateRun } from './run-files.ts';

const [BOSS, RARE, OFTEN, GUARD] = [1, 2, 3, 4];
const dungeon = createDungeon({
  bossIds: [BOSS, RARE, OFTEN],
  mobs: [{ mobId: BOSS, count: 1 }, { mobId: RARE, count: 1 }, { mobId: OFTEN, count: 0.5 }, { mobId: GUARD, count: 10 }],
  objects: [createLootableObject({ count: 3 })],
});

describe('estimateRun', () => {
  const corpses = new Map([[BOSS, 1000], [RARE, 200], [OFTEN, 2000]]);

  it('kills each boss as often as groups do, and few of the others', () => {
    const run = estimateRun(dungeon, { spawns: { trashFactor: 20, runs: {} }, corpses });
    expect(run).toEqual({
      mobs: [{ mobId: BOSS, count: 1 }, { mobId: RARE, count: 0.2 }, { mobId: OFTEN, count: 0.5 }, { mobId: GUARD, count: 2.5 }],
      objectCounts: [3],
      walkYards: null,
      map: null,
    });
  });

  it('kills everything when nothing is recorded', () => {
    const run = estimateRun(dungeon, { spawns: { trashFactor: 0, runs: {} }, corpses: new Map() });
    expect(run.mobs.map(({ count }) => count)).toEqual([1, 1, 0.5, 10]);
  });
});

describe('combineLoot', () => {
  it('adds up what the bosses and the others give in both kinds of run', () => {
    const run = { mobs: [{ mobId: BOSS, count: 1 }, { mobId: GUARD, count: 2 }], objectCounts: [], walkYards: null, map: null };
    const pools = new Map([
      [BOSS, createLootPool({ drops: [createDrop({ itemId: 5, units: 0.123456 }), createDrop({ itemId: 6, isQuestOnly: true })] })],
      [RARE, createLootPool({ drops: [createDrop({ itemId: 5, units: 1 }), createDrop({ itemId: 7, units: 0 })] })],
      [GUARD, createLootPool({ drops: [createDrop({ itemId: 5, units: 0.1 })], skins: [createDrop({ itemId: 8, units: 2 })] })],
    ]);
    expect(combineLoot(dungeon, run, pools)).toEqual({
      boss: [{ itemId: 5, unitsPerFullClear: 1.123, unitsPerBossRun: 0.1235 }],
      trash: [{ itemId: 5, unitsPerFullClear: 1, unitsPerBossRun: 0.2 }],
      skins: { boss: [], trash: [{ itemId: 8, unitsPerFullClear: 20, unitsPerBossRun: 4 }] },
    });
  });
});
