import { describe, expect, it } from 'vitest';
import { createItem, createMob } from '../../../tst/samples.ts';
import { createCreature, createRecord, createWorld } from '../testing/sources.ts';
import { createHealthTable } from './health.ts';
import type { Counts } from './kill-records.ts';
import { updateMobs } from './mob-facts.ts';
import { createNewDungeon } from './new-dungeon.ts';

const [FIRST, SECOND, THIRD, RARE, GUARD, UNSEEN] = [1, 2, 3, 4, 5, 6];
const SWORD = 70;
const place = { place: 'Alcaz Prison', placeKind: 'dungeon', levels: { low: 0, high: 0 }, health: null, spawnsUp: 0 } as const;
const mobs = [FIRST, SECOND, THIRD, RARE, GUARD, UNSEEN].map((id) => createMob({ ...place, id, rank: id === RARE ? 'rare' : 'normal' }));
const kills: Counts = new Map([[FIRST, 100], [SECOND, 40], [THIRD, 110], [RARE, 20], [GUARD, 400]]);
const sources = {
  records: { kills, corpses: new Map() },
  factors: { kills: 6, corpses: 8 },
  recordedNpcs: new Map([[THIRD, createRecord('Bossman Toof', 200, { [SWORD]: [60, 1, 1] })]]),
  items: new Map([[SWORD, createItem({ category: 'weapon' })]]),
};
const guide = { level: 58, bossIds: [FIRST, SECOND] };

describe('createNewDungeon', () => {
  const { dungeon, bossIds } = createNewDungeon('Alcaz Prison', mobs, guide, sources);

  it('counts each mob by its kills next to those of a boss', () => {
    expect(dungeon.mobs).toEqual([
      { mobId: FIRST, count: 1 },
      { mobId: SECOND, count: 1 },
      { mobId: THIRD, count: 1 },
      { mobId: RARE, count: 0.2 },
      { mobId: GUARD, count: 24 },
    ]);
    expect(dungeon).toMatchObject({ levels: { low: 58, high: 58 }, isCountedFromKills: true });
  });

  it('takes a mob that drops gear for a boss, and every rare', () => {
    expect(dungeon.bossIds).toEqual([FIRST, SECOND, THIRD, RARE]);
    expect(bossIds).toEqual(new Set([FIRST, SECOND, THIRD, RARE]));
  });

  it('prefers the corpses on Wowhead when it knows the bosses well', () => {
    const corpses = new Map([[FIRST, 1000], [SECOND, 1000], [THIRD, 1000], [GUARD, 500]]);
    const counted = createNewDungeon('Alcaz Prison', mobs, guide, { ...sources, records: { kills, corpses } });
    expect(counted.dungeon.mobs.find(({ mobId }) => mobId === GUARD)?.count).toBe(4);
  });

  it('counts one of each mob when too little is known', () => {
    const uncounted = createNewDungeon('Alcaz Prison', mobs, { level: 0, bossIds: [] }, sources);
    expect(uncounted.bossIds).toBeNull();
    expect(uncounted.dungeon.mobs.map(({ count }) => count)).toEqual(mobs.map(() => 10));
  });
});

describe('updateMobs', () => {
  const recordedNpcs = new Map([[GUARD, { ...createRecord('Guard', 1, {}), rank: 0 }]]);
  const newDungeon = createNewDungeon('Alcaz Prison', mobs, guide, sources);
  const findHealth = (level: number, kind: string): number => level * { normal: 50, elite: 150, boss: 400 }[kind === 'normal' || kind === 'boss' ? kind : 'elite'];
  const update = (changes: Parameters<typeof updateMobs>[0], newRaids: Parameters<typeof updateMobs>[1]['newRaids'] = []) =>
    updateMobs(changes, { dungeons: [newDungeon.dungeon], newDungeons: [newDungeon], newRaids, recordedNpcs, findHealth });

  it('fills in the level, health, and rank of a new mob', () => {
    const [first, , , , guard, unseen] = update(mobs);
    expect(first).toMatchObject({ levels: { low: 58, high: 58 }, health: 58 * 400, rank: 'elite', spawnsUp: 1, isEstimated: true });
    expect(guard).toMatchObject({ health: 58 * 50, rank: 'normal', spawnsUp: 24 });
    expect(unseen).toMatchObject({ health: 58 * 150, rank: 'elite', spawnsUp: 0 });
  });

  it('keeps what is known', () => {
    const [first] = update([createMob({ id: FIRST, rank: 'boss', health: 9000 })]);
    expect(first).toMatchObject({ levels: { low: 54, high: 55 }, health: 9000, rank: 'boss', spawnsUp: 1, isEstimated: false });
  });

  it('gives a new raid boss the level of a raid', () => {
    const boss = createMob({ ...place, id: 99, place: 'Hyjal Summit', placeKind: 'raid' });
    const [first, second] = update([boss, { ...boss, id: 98 }], [{ name: 'Hyjal Summit', bossIds: [99] }]);
    expect(first).toMatchObject({ levels: { low: 63, high: 63 }, rank: 'boss', health: null, spawnsUp: 1 });
    expect(second?.levels.high).toBe(0);
  });
});

describe('createHealthTable', () => {
  const inside = [1, 2, 3, 4].map((id) => createMob({ id, placeKind: 'dungeon' }));
  const creatures = new Map([
    [1, createCreature({ health: 9000 })],
    [2, createCreature({ health: 20_000 })],
    [3, createCreature({ health: 3000, rank: 0 })],
    [4, createCreature({ health: 1000, level: 50 })],
  ]);
  const findHealth = createHealthTable(inside, createWorld({ creatures }), new Map([[1, 5], [2, 1], [3, 5], [4, 5]]));

  it('tells bosses from other elites by how many stand there', () => {
    expect([findHealth(58, 'elite'), findHealth(58, 'boss'), findHealth(58, 'normal')]).toEqual([9000, 20_000, 3000]);
  });

  it('gives 0 without a mob of about that level', () => {
    expect(findHealth(20, 'elite')).toBe(0);
  });
});
