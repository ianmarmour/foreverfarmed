import { describe, expect, it } from 'vitest';
import { createMob, createMobFarm } from '../../../tst/samples.ts';
import { describeOwnDamage, describeSkippedSpawns, findFollowers } from './pull-texts.ts';

const CHARACTER = { damagePerSecond: 350, health: 5000 };

const createFighter = (damagePerSecond: number, killLimit = 100) => createMobFarm({ mob: createMob({ damagePerSecond }), health: 3500, killLimit });
const createCrowd = (skippedCount: number, worstDamage: number) =>
  createMobFarm({ company: { seconds: 5, copper: 0, spawnCount: 12, skippedCount, worstDamage } });

describe('describeOwnDamage', () => {
  it('says nothing of a mob that the character can take', () => expect(describeOwnDamage(createFighter(400), CHARACTER)).toBeNull());
  it('says nothing of a mob that nobody can farm', () => expect(describeOwnDamage(createFighter(4000, 0), CHARACTER)).toBeNull());
  it('advises kiting a hard hitter', () => {
    expect(describeOwnDamage(createFighter(800), CHARACTER)).toBe(
      "Hits hard: about 8,000 damage before it's dead at 350 DPS and 5,000 health. Kite it or heal through it; that time isn't in the kills per hour.",
    );
  });
  it('advises help against the worst', () => {
    expect(describeOwnDamage(createFighter(1800), CHARACTER)).toContain('about 18,000 damage before it\'s dead at 350 DPS and 5,000 health. Bring help;');
    expect(describeOwnDamage(createFighter(8000), CHARACTER)).toContain('far more damage than you can take');
  });
});

describe('describeSkippedSpawns', () => {
  it('says nothing when every spawn is safe', () => expect(describeSkippedSpawns(createCrowd(0, 0), CHARACTER)).toBeNull());
  it('counts the skipped ones', () => {
    expect(describeSkippedSpawns(createCrowd(3, 9000), CHARACTER)).toBe(
      "3 of its 12 spawn points pull more than you can take at 350 DPS and 5,000 health (about 9,000 damage before it's all dead), so they're skipped.",
    );
  });
  it('says when none is safe', () => expect(describeSkippedSpawns(createCrowd(12, 9000), CHARACTER)).toMatch(/^Every spawn point .* split the pulls or bring help\.$/));
});

it('names the three most common followers', () => {
  const fighter = { health: 1, damagePerSecond: 1, isElite: false };
  const crowded = [
    { spawnCount: 2, joiners: [{ mobId: 11, count: 1 }, { mobId: 12, count: 3 }] },
    { spawnCount: 1, joiners: [{ mobId: 13, count: 1 }, { mobId: 14, count: 5 }] },
  ];
  const pulls = { fighters: new Map([[13, { ...fighter, isElite: true }]]), pulls: new Map([[7441, { spawnCount: 9, crowded }]]) };

  expect(findFollowers(createMob(), pulls)).toEqual({ mobIds: [12, 14, 11], kindCount: 4, hasElites: true });
  expect(findFollowers(createMob({ id: 1 }), pulls)).toEqual({ mobIds: [], kindCount: 0, hasElites: false });
});
