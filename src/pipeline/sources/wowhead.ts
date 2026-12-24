// What Wowhead's database for WoW Forever has recorded, for the mobs and objects that the other sources know too little of.
// `npm run wowhead` adds pages to the file by hand.
import path from 'node:path';
import { z } from 'zod';
import { createTable } from '../../schema/codec.ts';
import { readData } from '../files.ts';
import type { MapPoint } from './npc.ts';

/** How often an item came up. */
interface RecordedDrop {
  /** How many of the corpses or gathers gave it. */
  readonly seen: number;
  /** How many it gives at a time on average, or null when the page doesn't say. */
  readonly average: number | null;
  readonly most: number;
}

/** What players got from looting something. */
interface RecordedLoot {
  /** The number of corpses, crates, or gathers. */
  readonly total: number;
  readonly drops: ReadonlyMap<number, RecordedDrop>;
}

/** One page of the database. */
interface WowheadRecord {
  readonly name: string;
  /** The day when the page was read. */
  readonly day: string;
  /** The game's number for its rank, or null for something that isn't a mob. */
  readonly rank: number | null;
  readonly levels: readonly [number, number] | null;
  /** Copper that a corpse gives on average. */
  readonly coin: number | null;
  readonly loot: RecordedLoot | null;
  readonly skins: RecordedLoot | null;
  /** Where it stands, by the name of the map. */
  readonly pins: ReadonlyMap<string, readonly MapPoint[]>;
}

/** The pages about objects, by their ID. */
type RecordedObjects = ReadonlyMap<number, WowheadRecord>;

/** Every page that was read, by its ID. */
interface WowheadRecords {
  readonly npcs: ReadonlyMap<number, WowheadRecord>;
  readonly objects: RecordedObjects;
  readonly items: ReadonlyMap<number, WowheadRecord>;
}

const storedDrop = z.tuple([z.number()]).rest(z.number());
const lootSchema = z
  .strictObject({
    of: z.number(),
    items: createTable(storedDrop.transform(([seen, average, most]): RecordedDrop => ({ seen, average: average ?? null, most: most ?? average ?? 1 }))),
  })
  .transform(({ of, items }): RecordedLoot => ({ total: of, drops: items }));
const range = z.tuple([z.number(), z.number()]);
const pinSchema = range.transform(([x, y]): MapPoint => ({ x, y }));
const recordSchema = z
  .strictObject({
    name: z.string(),
    day: z.string(),
    rank: z.number().optional(),
    lv: range.optional(),
    coin: z.number().optional(),
    drops: lootSchema.optional(),
    skin: lootSchema.optional(),
    pins: z.record(z.string(), z.array(pinSchema)).optional(),
  })
  .transform(({ name, day, rank, lv, coin, drops, skin, pins }): WowheadRecord => ({
    name,
    day,
    rank: rank ?? null,
    levels: lv ?? null,
    coin: coin ?? null,
    loot: drops ?? null,
    skins: skin ?? null,
    pins: new Map(Object.entries(pins ?? {})),
  }));
/** `source/wowhead.json`, where a page's key is its kind and its ID, such as `npc:1234`. */
const recordsSchema = z.record(z.templateLiteral([z.enum(['npc', 'object', 'item']), ':', z.number()]), recordSchema);

const FILE = path.resolve(import.meta.dirname, '../../../source/wowhead.json');

const readWowheadRecords = (): WowheadRecords => {
  const records = Object.entries(readData(FILE, recordsSchema));
  const pickKind = (kind: string): ReadonlyMap<number, WowheadRecord> =>
    new Map(records.filter(([key]) => key.startsWith(`${kind}:`)).map(([key, record]) => [Number(key.slice(kind.length + 1)), record]));
  return { npcs: pickKind('npc'), objects: pickKind('object'), items: pickKind('item') };
};

/**
 * What players gathered from a node, or from the one that it is a copy of: an "Ooze Covered Thorium Vein" gives what a "Small
 * Thorium Vein" does.
 */
const findRecordedLoot = (objects: RecordedObjects, objectId: number, name: string): RecordedLoot | null => {
  const own = objects.get(objectId)?.loot;
  if (own) return own;
  const plainName = name.replace('Ooze Covered Thorium', 'Small Thorium').replace('Ooze Covered ', '');
  return [...objects.values()].find((record) => record.loot && record.name === plainName)?.loot ?? null;
};

export { findRecordedLoot, readWowheadRecords };
export type { RecordedDrop, RecordedLoot, RecordedObjects, WowheadRecord, WowheadRecords };
