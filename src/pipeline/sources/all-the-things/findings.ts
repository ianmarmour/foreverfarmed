// What the data files of AllTheThings say about creatures and items.
import { z } from 'zod';
import { createTable } from '../../../schema/codec.ts';

/** A creature that a file names. */
interface CreatureEntry {
  readonly name: string | null;
  /** How many places it has on each map, by map ID. A map without exact places has 0. */
  readonly maps: ReadonlyMap<number, number>;
  /** The dungeon or raid that it is in. */
  readonly instance: string | null;
}

/** Everything that was read from the files of one version of the database. */
interface Findings {
  readonly creatures: ReadonlyMap<number, CreatureEntry>;
  /** The creatures that drop each item, by item ID. */
  readonly creatureDrops: ReadonlyMap<number, readonly number[]>;
  /** The objects that hold each item, by item ID. */
  readonly objectDrops: ReadonlyMap<number, readonly number[]>;
  /** The items that were never put into the game. */
  readonly neverMade: ReadonlySet<number>;
  /** The mobs that quests ask for one of, and never for more. */
  readonly singleTargets: ReadonlySet<number>;
  readonly fileCount: number;
  /** The version of the database. */
  readonly commit: string;
}

/** Raise it when the files are read in another way. They are then read again. */
const SCAN_VERSION = 3;

const storedCreature = z.tuple([z.string().nullable(), createTable(z.number()), z.string().nullable()]);
const creatureSchema = z.codec(storedCreature, z.custom<CreatureEntry>(), {
  decode: ([name, maps, instance]): CreatureEntry => ({ name, maps, instance }),
  encode: ({ name, maps, instance }): z.output<typeof storedCreature> => [name, maps, instance],
});
const idSetSchema = z.codec(z.record(z.string(), z.literal(1)), z.custom<ReadonlySet<number>>(), {
  decode: (stored): ReadonlySet<number> => new Set(Object.keys(stored).map(Number)),
  encode: (ids): Record<string, 1> => Object.fromEntries([...ids].map((id) => [id, 1 as const])),
});
const storedFindings = z.strictObject({
  npc: createTable(creatureSchema),
  drop: createTable(z.array(z.number())),
  odrop: createTable(z.array(z.number())),
  nyi: idSetSchema,
  single: idSetSchema,
  files: z.number(),
  commit: z.string(),
  v: z.number(),
});

const copyLists = (lists: ReadonlyMap<number, readonly number[]>): ReadonlyMap<number, number[]> => new Map([...lists].map(([itemId, ids]) => [itemId, [...ids]]));

/** `state/src/att.json`: what the last run read. */
const findingsSchema = z.codec(storedFindings, z.custom<Findings & { readonly version: number }>(), {
  decode: ({ npc, drop, odrop, nyi, single, files, commit, v }) => ({
    creatures: npc,
    creatureDrops: drop,
    objectDrops: odrop,
    neverMade: nyi,
    singleTargets: single,
    fileCount: files,
    commit,
    version: v,
  }),
  encode: ({ creatures, creatureDrops, objectDrops, neverMade, singleTargets, fileCount, commit, version }) => ({
    npc: creatures,
    drop: copyLists(creatureDrops),
    odrop: copyLists(objectDrops),
    nyi: neverMade,
    single: singleTargets,
    files: fileCount,
    commit,
    v: version,
  }),
});

/** The same file in a form that this version doesn't read, which counts as none. */
const otherVersionSchema = z.looseObject({ v: z.number().refine((version) => version !== SCAN_VERSION) }).transform(() => null);
const savedFindingsSchema = z.union([findingsSchema, otherVersionSchema]);

export { SCAN_VERSION, findingsSchema, savedFindingsSchema };
export type { CreatureEntry, Findings };
