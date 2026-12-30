// Loot that players recorded in WoW Forever, from Forever Drop Tables. https://github.com/valcheffnet/DropTables
import { z } from 'zod';
import { findMedian, sumBy } from '../../domain/statistics.ts';
import { createTable } from '../../schema/codec.ts';
import type { PipelineContext } from '../step.ts';
import { type SourceFile, readCopy, readOptionalSource, readSource } from './source-file.ts';

/** How often an item came up. */
interface DropCount {
  /** How many corpses gave it. */
  readonly drops: number;
  /** How many of it they gave together. */
  readonly units: number;
}

/** What groups of one size recorded of a mob. */
interface RecordedKills {
  readonly groupSize: number;
  readonly kills: number;
  /** The kills that left a corpse with something in it. */
  readonly corpses: number;
  /** The corpses that a recorder looked into. */
  readonly opened: number;
  readonly items: ReadonlyMap<number, DropCount>;
  /** The coin of the opened corpses in copper, and how many of them had any. */
  readonly coin: { readonly copper: number; readonly drops: number };
}

/** What was taken off the corpses that a recorder skinned. */
interface RecordedSkins {
  readonly skinned: number;
  readonly items: ReadonlyMap<number, DropCount>;
}

/** Everything that players recorded of a mob. */
interface RecordedMob {
  /** Its name, or null for the ones that were recorded by number only. */
  readonly name: string | null;
  /** The levels that were seen, or null when nobody noted one. */
  readonly levels: readonly [low: number, high: number] | null;
  /** How many kills there were on each map, by map ID. */
  readonly maps: ReadonlyMap<number, number>;
  readonly recorders: ReadonlySet<string>;
  /** How often a typical player killed it, or null when nobody did. */
  readonly killsPerPlayer: number | null;
  readonly groups: readonly RecordedKills[];
  readonly skins: RecordedSkins | null;
}

/** The whole database. */
interface DropTables {
  /** When it was made, in Unix seconds. */
  readonly builtAt: number;
  /** How many players' files it is made from. */
  readonly submissions: number;
  readonly mobs: ReadonlyMap<number, RecordedMob>;
  /** The quest items that the recorder leaves out. */
  readonly questItemIds: ReadonlySet<number>;
}

const createFile = (name: string): SourceFile => ({ url: `https://raw.githubusercontent.com/valcheffnet/DropTables/main/data/${name}`, name: `droptables/${name}` });
const MOBS_FILE = createFile('shared.json');
const QUEST_ITEMS_FILE = createFile('quest-items.json');

const itemsSchema = createTable(z.object({ drops: z.number(), qty: z.number().optional() }).transform(({ drops, qty }): DropCount => ({ drops, units: qty ?? drops })));
const bucketSchema = z.object({
  kills: z.number(),
  lootable: z.number(),
  opened: z.number(),
  items: itemsSchema,
  money: z.object({ copper: z.number(), drops: z.number() }),
});
/** A player's kills, which are listed by the size of the group for some. */
const playerKillsSchema = z.union([z.number(), createTable(z.number()).transform((sizes) => sumBy([...sizes.values()], (kills) => kills))]);

const findKillsPerPlayer = (players: readonly number[]): number | null => {
  const killers = players.filter((kills) => kills > 0);
  return killers.length > 0 ? findMedian(killers) : null;
};

const mobSchema = z
  .object({
    name: z.string().optional(),
    minLevel: z.number().optional(),
    maxLevel: z.number().optional(),
    maps: createTable(z.number()),
    from: z.record(z.string(), playerKillsSchema),
    buckets: createTable(bucketSchema),
    skins: z.object({ skinned: z.number(), items: itemsSchema }).optional(),
  })
  .transform(({ name, minLevel, maxLevel, maps, from, buckets, skins }): RecordedMob => ({
    name: name || null,
    levels: minLevel && maxLevel ? [minLevel, maxLevel] : null,
    maps,
    recorders: new Set(Object.keys(from)),
    killsPerPlayer: findKillsPerPlayer(Object.values(from)),
    groups: [...buckets].map(([groupSize, { kills, lootable, opened, items, money }]) => ({ groupSize, kills, corpses: lootable, opened, items, coin: money })),
    skins: skins ?? null,
  }));
const sharedSchema = z.object({ built: z.number(), submissions: z.number(), mobs: createTable(mobSchema) });
const questItemsSchema = z.object({ items: z.array(z.number()) });

const parseDropTables = (shared: string, questItems: string | null): DropTables => {
  const { built, submissions, mobs } = sharedSchema.parse(JSON.parse(shared));
  return { builtAt: built, submissions, mobs, questItemIds: new Set(questItems ? questItemsSchema.parse(JSON.parse(questItems)).items : []) };
};

const readDropTables = async (context: PipelineContext): Promise<DropTables> => {
  const shared = await readSource(MOBS_FILE, context);
  return parseDropTables(shared, await readOptionalSource(QUEST_ITEMS_FILE, context));
};

/** Reads the copy that the last refresh made its loot tables from. */
const readSavedDropTables = (context: Pick<PipelineContext, 'stateFolder'>): DropTables => {
  const shared = readCopy(MOBS_FILE, context);
  if (shared === null) throw new Error('There is no copy of Forever Drop Tables yet. Run the loot step first.');
  return parseDropTables(shared, readCopy(QUEST_ITEMS_FILE, context));
};

/** How many kills of each mob players recorded, by mob ID. */
const countRecordedKills = ({ mobs }: DropTables): ReadonlyMap<number, number> => new Map([...mobs].map(([mobId, { groups }]) => [mobId, sumBy(groups, ({ kills }) => kills)]));

export { countRecordedKills, readDropTables, readSavedDropTables };
export type { DropCount, DropTables, RecordedKills, RecordedMob, RecordedSkins };
