import { describe, expect, it } from 'vitest';
import { createDungeon } from '../../../tst/samples.ts';
import { createMobSpawn } from '../dungeons/samples.ts';
import type { MobSpawn, RunSpawns } from '../dungeons/places/spawn-file.ts';
import { type KillShares, measureKillShares } from './kill-shares.ts';

const [BOSS, GUARD, RAT] = [1, 2, 3];
const createRun = (mobs: readonly MobSpawn[]): RunSpawns => ({ mapId: 36, place: 'Deadmines', calmIds: [], mobs, objects: [] });

/** Measures a dungeon with a boss, ten guards, and a rat, or one wing of it. */
const measureShares = (corpses: Readonly<Record<number, number>>, wings: Readonly<Record<string, RunSpawns>> = {}): KillShares => {
  const runs = { East: createRun([createMobSpawn(BOSS, 0), ...Array.from({ length: 10 }, (_, index) => createMobSpawn(GUARD, index)), createMobSpawn(RAT, 0)]), ...wings };
  const dungeons = { East: createDungeon({ bossIds: [BOSS] }), West: createDungeon({ bossIds: [BOSS] }) };
  return measureKillShares('East', { dungeons, spawns: { trashFactor: 20, runs }, corpses: new Map(Object.entries(corpses).map(([mobId, count]) => [Number(mobId), count])) });
};

describe('measureKillShares', () => {
  it('compares the corpses of a mob with those of the bosses', () => {
    const { standing, bossCorpses, findShare } = measureShares({ [BOSS]: 500, [GUARD]: 500 });
    expect([standing.get(GUARD), bossCorpses]).toEqual([10, 500]);
    expect(findShare(GUARD)).toBe(0.5);
  });

  it('gives a mob without a record the usual share', () => {
    expect(measureShares({ [BOSS]: 500, [GUARD]: 500 }).findShare(RAT)).toBe(0.5);
    expect(measureShares({ [BOSS]: 500 }).findShare(RAT)).toBe(0.25);
  });

  it('never kills more than all of them, and hardly trusts a few corpses', () => {
    expect(measureShares({ [BOSS]: 500, [GUARD]: 5000 }).findShare(GUARD)).toBe(1);
    expect(measureShares({ [BOSS]: 50, [GUARD]: 50, [RAT]: 0 }).findShare(RAT)).toBeGreaterThan(0.1);
  });

  it('counts the runs of every wing on the same map', () => {
    const wing = createRun(Array.from({ length: 10 }, (_, index) => createMobSpawn(GUARD, index)));
    expect(measureShares({ [BOSS]: 500, [GUARD]: 500 }, { West: wing }).findShare(GUARD)).toBeCloseTo(0.25);
    expect(measureShares({ [BOSS]: 500, [GUARD]: 500 }, { West: { ...wing, mapId: 1 } }).findShare(GUARD)).toBe(0.5);
  });
});
