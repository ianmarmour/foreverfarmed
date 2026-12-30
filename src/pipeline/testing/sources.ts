// Small made-up entries of the sources, for the tests of several steps.
import type { ClassicCreature, ClassicDrop, ClassicObject, ClassicWorld } from '../sources/classic.ts';
import type { DropCount, RecordedKills, RecordedMob } from '../sources/drop-tables.ts';
import type { QuestieNpc } from '../sources/questie.ts';
import type { RecordedLoot, WowheadRecord } from '../sources/wowhead.ts';

const createCreature = (changes: Partial<ClassicCreature> = {}): ClassicCreature => ({
  coin: [0, 0],
  spawnCount: 1,
  respawnSeconds: null,
  spawnsUp: null,
  health: 5000,
  gap: null,
  damagePerSecond: null,
  level: 60,
  typeId: 6,
  rank: 1,
  isEventOnly: false,
  loot: null,
  skins: null,
  mapId: null,
  ...changes,
});

const createObject = (changes: Partial<ClassicObject> = {}): ClassicObject => ({ name: 'Dreamfoil', loot: new Map(), lockId: 29, spawnCount: 1, uses: [1, 1], ...changes });

const createWorld = (changes: Partial<ClassicWorld> = {}): ClassicWorld => ({
  items: new Map(),
  creatures: new Map(),
  objects: new Map(),
  objectSpawns: new Map(),
  instanceSpawns: new Map(),
  fixtures: new Map(),
  pools: new Map(),
  fishing: new Map(),
  craftedItemIds: new Set(),
  vendorItemIds: new Set(),
  ...changes,
});

/** An entry of a 1.12 loot table that gives one item at a time. */
const createClassicDrop = (chance: number, changes: Partial<ClassicDrop> = {}): ClassicDrop => ({ chance, count: chance, isForQuest: false, ...changes });

/** What players alone recorded of a mob, with how often and how many of each item they got. */
const createKills = (opened: number, drops: Readonly<Record<number, readonly [drops: number, units: number]>> = {}, changes: Partial<RecordedKills> = {}): RecordedKills => ({
  groupSize: 1,
  kills: opened,
  corpses: opened,
  opened,
  items: new Map(Object.entries(drops).map(([itemId, [count, units]]): [number, DropCount] => [Number(itemId), { drops: count, units }])),
  coin: { copper: 0, drops: 0 },
  ...changes,
});

const createRecordedMob = (changes: Partial<RecordedMob> = {}): RecordedMob => ({ name: null, levels: null, maps: new Map(), recorders: new Set(), killsPerPlayer: null, groups: [], skins: null, ...changes });

const createNpc = (changes: Partial<QuestieNpc> = {}): QuestieNpc => ({
  name: 'Totemic',
  title: '',
  minLevel: 54,
  maxLevel: 55,
  rank: 0,
  spawns: new Map(),
  zoneId: 0,
  friendlyTo: null,
  factionId: 0,
  health: 0,
  ...changes,
});

/** A page of Wowhead with how many of `total` gathers gave each item. */
const createRecord = (name: string, total: number, drops: Readonly<Record<number, readonly [seen: number, average: number, most: number]>>): WowheadRecord => {
  const loot: RecordedLoot = { total, drops: new Map(Object.entries(drops).map(([itemId, [seen, average, most]]) => [Number(itemId), { seen, average, most }])) };
  return { name, day: '2026-12-24', rank: null, levels: null, coin: null, loot, skins: null, pins: new Map() };
};

export { createClassicDrop, createCreature, createKills, createNpc, createObject, createRecord, createRecordedMob, createWorld };
