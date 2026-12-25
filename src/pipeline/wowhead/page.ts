// Reads the reports of the wowhead tool in ianmarmour/loot-ledger. Each is one page of Wowhead's WoW Forever database.
import { z } from 'zod';

const rowSchema = z.object({
  id: z.number(),
  /** How many corpses gave the item, of how many, or null when the page only has a percentage. */
  drops: z.number().nullable(),
  outOf: z.number().nullable(),
  /** How many come at a time, such as `1-3`. */
  stack: z.string().optional(),
});

const pageSchema = z.object({
  kind: z.enum(['npc', 'object', 'item']),
  id: z.number(),
  wowhead: z.object({
    fetchedAt: z.string(),
    name: z.string(),
    /** The lines of the box beside the page, such as `Level: 55 - 57`. */
    facts: z.array(z.string()),
    maps: z.array(z.object({ name: z.string(), coords: z.array(z.tuple([z.number(), z.number()])) })),
    tables: z.array(z.object({ kind: z.string(), rows: z.array(rowSchema) })),
  }),
});

/** One page, as the tool reports it. */
type WowheadPage = z.output<typeof pageSchema>;

/** A list of items on a page. */
type PageTable = WowheadPage['wowhead']['tables'][number];

/** Reads the reports of a file, which has them one after another or in a list. */
const readPages = (text: string): readonly WowheadPage[] =>
  text
    .split(/^(?=[{[])/m)
    .filter((part) => part.trim())
    .flatMap((part) => z.union([pageSchema.transform((page) => [page]), z.array(pageSchema)]).parse(JSON.parse(part)));

export { readPages };
export type { PageTable, WowheadPage };
