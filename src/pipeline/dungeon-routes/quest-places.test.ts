import { describe, expect, it } from 'vitest';
import { createInstanceSpawn, createMobSpawn } from '../dungeons/samples.ts';
import type { RunSpawns } from '../dungeons/places/spawn-file.ts';
import type { DungeonQuest, QuestTarget } from '../sources/dungeon-guide.ts';
import { createClassicDrop, createObject, createWorld } from '../testing/sources.ts';
import { type QuestSources, listQuestPlaces } from './quest-places.ts';

const MAP = 36;
const [GIVER, CROWD, CHEST, ALTAR, ITEM] = [1, 2, 50, 60, 70];
const createRun = (x: number): RunSpawns => ({ mapId: MAP, place: 'Deadmines', calmIds: [], mobs: [createMobSpawn(9, x)], objects: [] });
const world = createWorld({
  instanceSpawns: new Map([[GIVER, [createInstanceSpawn(MAP, 10), createInstanceSpawn(1, 0)]], [CROWD, [1, 2, 3, 4].map((x) => createInstanceSpawn(MAP, x))]]),
  objects: new Map([[CHEST, createObject({ name: 'Old Chest', loot: new Map([[ITEM, createClassicDrop(1)]]) })]]),
  objectSpawns: new Map([[CHEST, [{ mapId: MAP, x: 90, y: 0, z: 0, respawnSeconds: 0, poolId: 0 }]]]),
  fixtures: new Map([[ALTAR, { name: 'Altar', places: [{ mapId: MAP, x: 10, y: 0, z: 0 }] }]]),
});
const sources: QuestSources = { world, spawns: { trashFactor: 5, runs: { East: createRun(0) } }, findMobName: (mobId) => (mobId === GIVER ? 'Thistlenettle' : '') };
const createQuest = (name: string, ...targets: readonly QuestTarget[]): DungeonQuest => ({ name, targets });

describe('listQuestPlaces', () => {
  it('finds people, objects, and what holds an item', () => {
    const quests = [createQuest('Cards', { kind: 'npc', id: GIVER }), createQuest('Relic', { kind: 'item', id: ITEM })];
    expect(listQuestPlaces('East', quests, sources)).toEqual([
      { target: 'Thistlenettle', quests: ['Cards'], places: [{ x: 10, y: 0, z: 0 }] },
      { target: 'Old Chest', quests: ['Relic'], places: [{ x: 90, y: 0, z: 0 }] },
    ]);
  });

  it('puts quests with the same place together', () => {
    const quests = [createQuest('Cards', { kind: 'npc', id: GIVER }, { kind: 'npc', id: GIVER }), createQuest('Prayer', { kind: 'object', id: ALTAR })];
    expect(listQuestPlaces('East', quests, sources)).toMatchObject([{ target: 'Thistlenettle', quests: ['Cards', 'Prayer'] }]);
  });

  it('leaves out what is in many places, and what has no name', () => {
    const quests = [createQuest('Rats', { kind: 'npc', id: CROWD }), createQuest('Nothing', { kind: 'object', id: 999 })];
    expect(listQuestPlaces('East', quests, { ...sources, findMobName: () => 'Rat' })).toEqual([]);
  });

  it('gives each place to the closest wing of its map', () => {
    const wings = { ...sources, spawns: { trashFactor: 5, runs: { East: createRun(0), West: createRun(100) } } };
    const quests = [createQuest('Both', { kind: 'npc', id: GIVER }, { kind: 'object', id: CHEST })];
    expect(['East', 'West'].map((name) => listQuestPlaces(name, quests, wings).map(({ target }) => target))).toEqual([['Thistlenettle'], ['Old Chest']]);
  });
});
