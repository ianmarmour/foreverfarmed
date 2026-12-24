import { describe, expect, it } from 'vitest';
import { createMob } from '../../../tst/samples.ts';
import type { Mob } from '../../schema/mob.ts';
import { type BossSources, measureCorpseFactor, settleBosses } from './bosses.ts';

const [WARDEN, KEEPER, CAPTAIN, GUARD, OTHER] = [1, 2, 3, 4, 5];
const elite = (id: number, changes: Partial<Mob> = {}): Mob => createMob({ id, rank: 'elite', placeKind: 'dungeon', ...changes });
const count = (mobId: number, amount: number) => ({ mobId, count: amount });

/** Three bosses that stand there, twenty guards, and another mob. */
const counts = [count(WARDEN, 1), count(KEEPER, 1), count(CAPTAIN, 1), count(GUARD, 20), count(OTHER, 1)];
const guideIds = new Set([WARDEN, KEEPER]);
const createSources = (other: Mob, kills: number, changes: Partial<BossSources> = {}): BossSources => ({
  mobs: new Map([elite(WARDEN), elite(KEEPER), elite(CAPTAIN), elite(GUARD), other].map((mob) => [mob.id, mob])),
  records: { kills: new Map([[WARDEN, 100], [KEEPER, 90], [CAPTAIN, 110], [GUARD, 400], [OTHER, kills]]), corpses: new Map() },
  standing: new Map([[WARDEN, 1], [KEEPER, 1], [CAPTAIN, 1], [GUARD, 20], [OTHER, 1]]),
  calmIds: new Set(),
  ...changes,
});
const findOther = (sources: BossSources) => {
  const { mobs, bossIds } = settleBosses(counts, guideIds, sources);
  return { count: mobs.find(({ mobId }) => mobId === OTHER)?.count ?? 0, isBoss: bossIds.includes(OTHER) };
};

describe('settleBosses', () => {
  it('takes the listed fights and the elites that a dungeon has one of', () => {
    expect(settleBosses(counts, guideIds, createSources(elite(OTHER), 100)).bossIds).toEqual([WARDEN, KEEPER, CAPTAIN, OTHER]);
  });

  it('counts a rare as often as it is killed', () => {
    expect(findOther(createSources(elite(OTHER, { rank: 'rareElite' }), 25))).toEqual({ count: 0.25, isBoss: true });
    expect(findOther(createSources(elite(OTHER, { rank: 'rare' }), 80))).toEqual({ count: 1, isBoss: true });
  });

  it('counts a mob that a script brings in waves by its kills', () => {
    const standing = new Map([[WARDEN, 1], [KEEPER, 1], [CAPTAIN, 1], [GUARD, 20]]);
    expect(findOther(createSources(elite(OTHER, { rank: 'normal' }), 600, { standing }))).toEqual({ count: 6, isBoss: false });
  });

  it.each([
    ['nobody killed', createSources(elite(OTHER), 0), { count: 0, isBoss: false }],
    ['attacks nobody and is rarely killed', createSources(elite(OTHER), 40, { calmIds: new Set([OTHER]) }), { count: 1, isBoss: false }],
    ['dies more than twice in a run', createSources(elite(OTHER), 250), { count: 1, isBoss: false }],
    ['has an estimated rank', createSources(elite(OTHER, { isEstimated: true }), 100), { count: 1, isBoss: false }],
  ])('does not take a mob for a boss that %s', (_, sources, expected) => {
    expect(findOther(sources)).toEqual(expected);
  });

  it('keeps every count when too few kills were recorded', () => {
    const settled = settleBosses(counts, guideIds, createSources(elite(OTHER), 0, { records: { kills: new Map([[WARDEN, 4]]), corpses: new Map() } }));
    expect(settled.mobs).toEqual(counts);
    expect(settled.killFactor).toBeNull();
  });

  it('prefers the corpses on Wowhead when it knows the bosses well', () => {
    const corpses = new Map([[WARDEN, 1000], [KEEPER, 1000], [CAPTAIN, 1000], [OTHER, 500]]);
    expect(findOther(createSources(elite(OTHER, { rank: 'rare' }), 100, { records: { ...createSources(elite(OTHER), 100).records, corpses } }))).toEqual({ count: 0.5, isBoss: true });
  });

  it('measures how much less fully other mobs are recorded', () => {
    expect(settleBosses(counts, guideIds, createSources(elite(OTHER), 100)).killFactor).toBe(5);
  });
});

describe('measureCorpseFactor', () => {
  const trashIds = [11, 12, 13, 14, 15];
  const standing = new Map([[WARDEN, 1], ...trashIds.map((id) => [id, 10] as const)]);
  const settled = { mobs: [count(WARDEN, 1), ...trashIds.map((id) => count(id, 10))], bossIds: [WARDEN], killFactor: null };

  it('compares the corpses of the other mobs with those of a boss', () => {
    const corpses = new Map([[WARDEN, 1000], ...trashIds.map((id) => [id, 2000] as const)]);
    expect(measureCorpseFactor(settled, { ...createSources(elite(OTHER), 0), standing, records: { kills: new Map(), corpses } })).toBe(5);
  });

  it('gives null when fewer than five other mobs are known well', () => {
    const corpses = new Map([[WARDEN, 1000], [11, 2000], [12, 99]]);
    expect(measureCorpseFactor(settled, { ...createSources(elite(OTHER), 0), standing, records: { kills: new Map(), corpses } })).toBeNull();
  });
});
