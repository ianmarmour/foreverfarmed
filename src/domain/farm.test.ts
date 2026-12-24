import { describe, expect, it } from 'vitest';
import { createMob } from '../../tst/samples.ts';
import type { Mob } from '../schema/mob.ts';
import type { MobPulls } from '../schema/pull.ts';
import { type FarmSettings, calculateFarm, learnTypicalMobs } from './farm.ts';

const SETTINGS: FarmSettings = { damagePerSecond: 350, health: 5000, travelSpeed: 7, layerSwaps: 0 };
const GUARD = { health: 3500, damagePerSecond: 100, isElite: false };
const OGRE = { health: 35_000, damagePerSecond: 1000, isElite: true };

const farm = (mob: Partial<Mob> = {}, settings: Partial<FarmSettings> = {}, pulls?: MobPulls) =>
  calculateFarm(createMob(mob), {
    settings: { ...SETTINGS, ...settings },
    typical: { findHealth: () => 7000, spawnGap: 30 },
    pulls: { fighters: new Map([[2, GUARD], [3, OGRE]]), pulls: new Map(pulls ? [[7441, pulls]] : []) },
    killValues: new Map([[7441, { total: 10_000, fromAuctions: 0, topDrops: [] }], [2, { total: 5000, fromAuctions: 0, topDrops: [] }]]),
  });

describe('calculateFarm', () => {
  it('adds up the fight, the way, and looting', () => {
    expect(farm()).toMatchObject({ secondsPerKill: 10 + 2 + 3, killLimit: 120, killsPerHour: 120, copperPerHour: 12_000 });
  });

  it('is limited by the pace when there are plenty of spawns', () => {
    expect(farm({ spawnCount: 100, spawnsUp: 100 }).killsPerHour).toBe(3600 / 15);
  });

  it('finds the mobs of another layer with a swap', () => {
    expect(farm({}, { layerSwaps: 2 }).killLimit).toBe(120 + 2 * 10);
  });

  it('counts a rare once, and a swap only as often as it has respawned', () => {
    expect(farm({ rank: 'rare', spawnsUp: 5, respawnSeconds: 36_000 }, { layerSwaps: 10 }).killLimit).toBeCloseTo(0.1 + 10 * 0.1);
  });

  it.each([
    ['a dungeon by its resets', { placeKind: 'dungeon' }, 50],
    ['a raid by its lockout', { placeKind: 'raid', place: 'Molten Core' }, 10 / 168],
    ['a mob without a known place as nothing', { spawnsUp: 0 }, 0],
    ['a mob without a known level as nothing', { levels: { low: 0, high: 0 } }, 0],
  ] as const)('counts %s', (_, mob, killLimit) => {
    expect(farm(mob).killLimit).toBeCloseTo(killLimit);
  });

  it('uses a typical health and spawn gap when they are unknown', () => {
    expect(farm({ health: null, spawnGap: null })).toMatchObject({ health: 7000, secondsPerKill: 20 + 30 / 7 + 3 });
  });
});

describe('calculateFarm with other mobs around', () => {
  it('takes their time off the kills, and never adds gold for them', () => {
    const alone = farm({ spawnCount: 100, spawnsUp: 100 });
    const together = farm({ spawnCount: 100, spawnsUp: 100 }, {}, { spawnCount: 100, crowded: [{ spawnCount: 100, joiners: [{ mobId: 2, count: 1 }] }] });

    expect(together.company).toMatchObject({ seconds: 13, copper: 50, skippedCount: 0 });
    expect(together.killsPerHour).toBeLessThan(alone.killsPerHour);
    expect(together.copperPerHour).toBeLessThanOrEqual(alone.copperPerHour);
  });

  it('skips the spawn points that pull too much while there are safer ones', () => {
    const { company, killLimit } = farm({}, {}, { spawnCount: 10, crowded: [{ spawnCount: 4, joiners: [{ mobId: 3, count: 1 }] }] });

    expect(company).toMatchObject({ skippedCount: 4, seconds: 0 });
    expect(company.worstDamage).toBeGreaterThan(5000);
    expect(killLimit).toBeCloseTo(120 * 0.6);
  });

  it('keeps its gold per hour when every spawn point pulls too much', () => {
    const { company, copperPerHour } = farm({}, {}, { spawnCount: 10, crowded: [{ spawnCount: 10, joiners: [{ mobId: 3, count: 1 }] }] });

    expect(company.skippedCount).toBe(10);
    expect(copperPerHour).toBeGreaterThan(0);
  });

  it('never skips a mob because of the mob itself', () => {
    expect(farm({ damagePerSecond: 10_000 }).company.skippedCount).toBe(0);
  });
});

describe('learnTypicalMobs', () => {
  const typical = learnTypicalMobs([createMob({ health: 1000 }), createMob({ health: 3000 }), createMob({ health: 2000 }), createMob({ health: null, spawnGap: null })]);

  it('is the median of mobs with the same rank and level', () => {
    expect(typical.findHealth('normal', 55)).toBe(2000);
    expect(typical.spawnGap).toBe(14);
  });

  it('falls back to normal mobs, and then to the level', () => {
    expect(typical.findHealth('elite', 55)).toBe(2000);
    expect(typical.findHealth('normal', 10)).toBe(460);
  });
});
