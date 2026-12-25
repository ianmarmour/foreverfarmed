import { describe, expect, it } from 'vitest';
import type { ClassicCreature } from '../sources/classic.ts';
import type { QuestieNpc } from '../sources/questie.ts';
import { createCreature } from '../testing/sources.ts';
import { listAttackers } from './attackers.ts';
import { type OpenWorldMob, createAttackCheck, listMobSpawns, listOpenWorldMobs } from './mobs.ts';
import { createPullTable } from './pulls.ts';

const ZONE = 361;
const CITY = 1637;

const createNpc = (changes: Partial<QuestieNpc> = {}): QuestieNpc => ({
  name: 'Totemic',
  title: '',
  minLevel: 53,
  maxLevel: 54,
  rank: 0,
  health: 2900,
  factionId: 414,
  friendlyTo: null,
  zoneId: ZONE,
  spawns: new Map([[ZONE, [{ x: 10, y: 10 }]]]),
  ...changes,
});
const createRecorded = (changes: Partial<QuestieNpc> = {}) => ({ ...createNpc(changes), respawnSeconds: 0 });
const createMob = (mobId: number, changes: Partial<OpenWorldMob> = {}): OpenWorldMob => ({ mobId, level: 55, health: 3000, damagePerSecond: 80, isElite: false, factionId: 1, spawns: new Map([[ZONE, [{ x: 10, y: 10 }]]]), ...changes });
const list = (questie: ReadonlyMap<number, QuestieNpc>, norgannon = new Map<number, ReturnType<typeof createRecorded>>(), creatures: ReadonlyMap<number, ClassicCreature> = new Map()) =>
  listOpenWorldMobs({ questie, norgannon, creatures });

describe('listOpenWorldMobs', () => {
  it('describes a mob', () => {
    expect(list(new Map([[1, createNpc({ rank: 1 })]]))).toEqual([
      { mobId: 1, level: 54, health: 2900, damagePerSecond: 60, isElite: true, factionId: 414, spawns: new Map([[ZONE, [{ x: 10, y: 10 }]]]) },
    ]);
  });

  it.each([{ friendlyTo: 'H' }, { minLevel: 40, maxLevel: 41 }, { minLevel: 63, maxLevel: 64 }])('leaves out %o', (changes) => {
    expect(list(new Map([[1, createNpc(changes)]]))).toEqual([]);
  });

  it.each([
    { description: 'a mob that players summon', changes: { spawnCount: 0 }, respawnSeconds: 0, count: 0 },
    { description: 'a mob that never comes back by itself', changes: { spawnCount: 0 }, respawnSeconds: 999_999_999, count: 0 },
    { description: 'a mob of an event', changes: { isEventOnly: true }, respawnSeconds: 360, count: 0 },
    { description: 'a mob without a spawn in 1.12 that players saw come back', changes: { spawnCount: 0 }, respawnSeconds: 360, count: 1 },
    { description: 'a mob that always stands there', changes: {}, respawnSeconds: 0, count: 1 },
  ])('counts $description $count times', ({ changes, respawnSeconds, count }) => {
    expect(list(new Map([[1, createNpc()]]), new Map([[1, { ...createNpc(), respawnSeconds }]]), new Map([[1, createCreature(changes)]]))).toHaveLength(count);
  });

  it('fills in what QuestieDB does not know', () => {
    const unknown = createNpc({ minLevel: 0, maxLevel: 0, health: 0, factionId: 0, spawns: new Map() });
    const [mob] = list(new Map([[1, unknown]]), new Map([[1, createRecorded({ minLevel: 60, maxLevel: 60, factionId: 7 })]]));
    expect(mob).toMatchObject({ level: 60, health: 3000, damagePerSecond: 20, factionId: 7, spawns: new Map([[ZONE, [{ x: 10, y: 10 }]]]) });
  });

  it('guesses an elite to have three times the health', () => {
    expect(list(new Map([[1, createNpc({ rank: 1, health: 0, maxLevel: 60 })]]))[0]?.health).toBe(9000);
  });
});

describe('createAttackCheck', () => {
  const isAttacking = createAttackCheck({
    factions: [{ ID: '1', EnemyGroup: '1' }, { ID: '2', EnemyGroup: '2' }, { ID: '6', EnemyGroup: '6' }, { ID: '7', EnemyGroup: '0' }],
    areas: [{ ID: String(CITY), Flags_0: '256' }, { ID: String(ZONE), Flags_0: '64' }],
  });

  it('asks for an enemy of every player or of both factions', () => {
    expect([1, 2, 6, 7].map((factionId) => isAttacking(factionId, ZONE))).toEqual([true, false, true, false]);
  });

  it('takes unknown factions to attack, except in a city', () => {
    expect([ZONE, CITY].map((zoneId) => isAttacking(99, zoneId))).toEqual([true, false]);
  });
});

describe('listAttackers', () => {
  it('lists the mobs that attack, from left to right', () => {
    const mobs = [createMob(1, { spawns: new Map([[ZONE, [{ x: 20.004, y: 1 }, { x: 5, y: 9 }, { x: 5, y: 1 }, { x: -1, y: -1 }]]]) }), createMob(2, { factionId: 2 })];
    const attackers = listAttackers(mobs, [ZONE, CITY], (factionId) => factionId === 1);
    expect([...attackers.keys()]).toEqual([ZONE]);
    expect(attackers.get(ZONE)?.map(({ x, y }) => [x, y])).toEqual([[5, 1], [5, 9], [20, 1]]);
  });
});

describe('createPullTable', () => {
  const scales = new Map([[ZONE, { across: 10, down: 10 }]]);

  it('groups the spawn points of a mob by who joins', () => {
    const farmed = createMob(1, { spawns: new Map([[ZONE, [{ x: 10, y: 10 }, { x: 50, y: 50 }, { x: 11, y: 10 }]], [5, [{ x: 1, y: 1 }]]]) });
    const guard = createMob(2, { isElite: true, spawns: new Map([[ZONE, [{ x: 10.5, y: 10 }, { x: 10.5, y: 11 }, { x: 53, y: 50 }]]]) });
    const mobs = [farmed, guard];
    const table = createPullTable({ mobs, spawns: new Map(mobs.map(({ mobId, spawns }) => [mobId, spawns])), scales, isAttacking: (factionId) => factionId === 1 });
    expect(table.pulls.get(1)).toEqual({ spawnCount: 3, crowded: [{ spawnCount: 2, joiners: [{ mobId: 2, count: 2 }] }] });
    expect(table.fighters.get(2)).toEqual({ health: 3000, damagePerSecond: 80, isElite: true });
  });

  it('leaves out a mob that always fights alone', () => {
    const mobs = [createMob(1), createMob(2, { factionId: 2 })];
    expect(createPullTable({ mobs: mobs.slice(1), spawns: new Map([[1, createMob(1).spawns]]), scales, isAttacking: (factionId) => factionId === 1 })).toEqual({ fighters: new Map(), pulls: new Map() });
  });
});

describe('listMobSpawns', () => {
  it('takes the places that players recorded when QuestieDB has none', () => {
    const recorded = createRecorded();
    const spawns = listMobSpawns({ questie: new Map([[1, createNpc({ spawns: new Map() })]]), norgannon: new Map([[1, recorded], [2, recorded]]), creatures: new Map() });
    expect([...spawns]).toEqual([[1, recorded.spawns], [2, recorded.spawns]]);
  });
});
