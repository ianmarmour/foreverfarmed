// Small made-up entries of the sources, for the tests of several steps.
import type { ClassicCreature, ClassicObject, ClassicWorld } from '../sources/classic.ts';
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
  pools: new Map(),
  fishing: new Map(),
  craftedItemIds: new Set(),
  vendorItemIds: new Set(),
  ...changes,
});

/** A page of Wowhead with how many of `total` gathers gave each item. */
const createRecord = (name: string, total: number, drops: Readonly<Record<number, readonly [seen: number, average: number, most: number]>>): WowheadRecord => {
  const loot: RecordedLoot = { total, drops: new Map(Object.entries(drops).map(([itemId, [seen, average, most]]) => [Number(itemId), { seen, average, most }])) };
  return { name, day: '2026-12-24', rank: null, levels: null, coin: null, loot, skins: null, pins: new Map() };
};

export { createCreature, createObject, createRecord, createWorld };
