// What Wowhead's database for WoW Forever has recorded, for the mobs and objects that the other sources know too little of.
// `npm run wowhead` adds pages to the file by hand.
import fs from 'node:fs';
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

const range = z.tuple([z.number(), z.number()]);

const storedDrop = z.tuple([z.number(), z.number().optional(), z.number().optional()]);
/** The file has only the count of an item that comes one at a time, and leaves out a most that is the same as the average. */
const dropSchema = z.codec(storedDrop, z.custom<RecordedDrop>(), {
  decode: ([seen, average, most]): RecordedDrop => ({ seen, average: average ?? null, most: most ?? average ?? 1 }),
  encode: ({ seen, average, most }): z.output<typeof storedDrop> => {
    if (average === null) return [seen];
    return most === average ? [seen, average] : [seen, average, most];
  },
});

const lootSchema = z.codec(z.strictObject({ of: z.number(), items: createTable(dropSchema) }), z.custom<RecordedLoot>(), {
  decode: ({ of, items }): RecordedLoot => ({ total: of, drops: items }),
  encode: ({ total, drops }) => ({ of: total, items: drops }),
});

const pinSchema = z.codec(range, z.custom<MapPoint>(), { decode: ([x, y]): MapPoint => ({ x, y }), encode: ({ x, y }): [number, number] => [x, y] });

const storedRecord = z.strictObject({
  name: z.string(),
  day: z.string(),
  rank: z.number().optional(),
  lv: range.optional(),
  coin: z.number().optional(),
  drops: lootSchema.optional(),
  skin: lootSchema.optional(),
  pins: z.record(z.string(), z.array(pinSchema)).optional(),
});
const recordSchema = z.codec(storedRecord, z.custom<WowheadRecord>(), {
  decode: ({ name, day, rank, lv, coin, drops, skin, pins }): WowheadRecord => ({
    name,
    day,
    rank: rank ?? null,
    levels: lv ?? null,
    coin: coin ?? null,
    loot: drops ?? null,
    skins: skin ?? null,
    pins: new Map(Object.entries(pins ?? {})),
  }),
  encode: ({ name, day, rank, levels, coin, loot, skins, pins }): z.output<typeof storedRecord> => ({
    name,
    day,
    rank: rank ?? undefined,
    lv: levels ? [levels[0], levels[1]] : undefined,
    coin: coin ?? undefined,
    drops: loot ?? undefined,
    skin: skins ?? undefined,
    pins: pins.size > 0 ? Object.fromEntries([...pins].map(([map, points]) => [map, [...points]])) : undefined,
  }),
});

/** `source/wowhead.json`, where a page's key is its kind and its ID, such as `npc:1234`. */
const pagesSchema = z.record(z.templateLiteral([z.enum(['npc', 'object', 'item']), ':', z.number()]), recordSchema);

/** Every page that was read, by its key. */
type WowheadPages = z.output<typeof pagesSchema>;

const FILE = path.resolve(import.meta.dirname, '../../../source/wowhead.json');

const readWowheadPages = (file = FILE): WowheadPages => readData(file, pagesSchema);

/** Writes one line for each page, in the order of their IDs, so that a change is easy to read in a pull request. */
const writeWowheadPages = (pages: WowheadPages, file = FILE): void => {
  const lines = Object.entries(pagesSchema.encode(pages))
    .toSorted(([first], [second]) => first.localeCompare(second, 'en', { numeric: true }))
    .map(([key, page]) => `${JSON.stringify(key)}:${JSON.stringify(page)}`);
  fs.writeFileSync(file, `{\n${lines.join(',\n')}\n}\n`);
};

const readWowheadRecords = (): WowheadRecords => {
  const records = Object.entries(readWowheadPages());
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

export { findRecordedLoot, readWowheadPages, readWowheadRecords, writeWowheadPages };
export type { RecordedDrop, RecordedLoot, RecordedObjects, WowheadPages, WowheadRecord, WowheadRecords };
