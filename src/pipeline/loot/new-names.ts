// The names of mobs and items that are so new that no other source has them, from the Blizzard API. Every answer is kept in
// `state`, so each is asked for once.
import path from 'node:path';
import { z } from 'zod';
import { fetchBlizzard, fetchToken, localizedNameSchema } from '../requests/blizzard.ts';
import { attempt } from '../fallback.ts';
import { readOptionalData, writeData } from '../files.ts';
import type { PipelineContext } from '../step.ts';

/** The languages of the site. */
const namesSchema = z.strictObject({
  en: z.string().optional(),
  de: z.string().optional(),
  es: z.string().optional(),
  fr: z.string().optional(),
  pt: z.string().optional(),
  ru: z.string().optional(),
  ko: z.string().optional(),
  zh: z.string().optional(),
  tw: z.string().optional(),
});
/** A name in every language that has one. */
type LocalizedNames = Readonly<z.output<typeof namesSchema>>;

/** What the API says about an item. */
interface NewItem {
  readonly names: LocalizedNames;
  /** The game's number for its quality, or -1 when that is not known. */
  readonly quality: number;
  readonly vendorPrice: number;
  readonly bindsOnPickup: boolean;
  readonly requiredLevel: number;
  readonly classId: number | null;
  readonly subclassId: number | null;
}

/** What the API had, by ID. */
interface NewNames {
  readonly mobs: ReadonlyMap<number, LocalizedNames>;
  readonly items: ReadonlyMap<number, NewItem>;
}

/** The IDs that no other source has. */
interface UnknownIds {
  readonly mobIds: readonly number[];
  readonly itemIds: readonly number[];
}

/** An ID that the API didn't know, and when it was asked in Unix seconds. */
const missSchema = z.strictObject({ miss: z.number() });
const storedItem = z.strictObject({
  n: namesSchema,
  q: z.number(),
  s: z.number(),
  b: z.literal([0, 1]),
  r: z.number(),
  c: z.number().nullable(),
  sc: z.number().nullable(),
});
/** `state/creatures.json` */
const savedMobsSchema = z.record(z.string(), z.union([missSchema, namesSchema]));
/** `state/items-api.json` */
const savedItemsSchema = z.record(z.string(), z.union([missSchema, storedItem]));

type SavedMobs = z.output<typeof savedMobsSchema>;
type SavedItems = z.output<typeof savedItemsSchema>;
type SavedItem = SavedItems[string];

const mobSchema = z.object({ name: localizedNameSchema.optional() });
const itemSchema = z.object({
  name: localizedNameSchema.optional(),
  quality: z.object({ type: z.string().optional() }).optional(),
  sell_price: z.number().optional(),
  required_level: z.number().optional(),
  preview_item: z.object({ binding: z.object({ type: z.string().optional() }).optional() }).optional(),
  item_class: z.object({ id: z.number().optional() }).optional(),
  item_subclass: z.object({ id: z.number().optional() }).optional(),
});

const QUALITIES = ['POOR', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'ARTIFACT', 'HEIRLOOM'];
/** The API of WoW Forever is behind the game. Many items that it doesn't have yet are also in Classic Era. */
const NAMESPACES = ['static-forever-us', 'static-classic1x-us'];
/** An ID without an answer is asked for again after this many seconds. */
const RETRY_AFTER = 3 * 86_400;
const MOST_REQUESTS = 600;

const getSeconds = (): number => Math.floor(Date.now() / 1000);

const listNames = (name: z.output<typeof localizedNameSchema> = {}): LocalizedNames => ({
  en: name.en_US,
  de: name.de_DE,
  es: name.es_ES,
  fr: name.fr_FR,
  pt: name.pt_BR,
  ru: name.ru_RU,
  ko: name.ko_KR,
  zh: name.zh_CN,
  tw: name.zh_TW,
});

const convertItem = (item: z.output<typeof itemSchema>): SavedItem => ({
  n: listNames(item.name),
  q: QUALITIES.indexOf(item.quality?.type ?? ''),
  s: item.sell_price ?? 0,
  b: item.preview_item?.binding?.type === 'ON_ACQUIRE' ? 1 : 0,
  r: item.required_level ?? 0,
  c: item.item_class?.id ?? null,
  sc: item.item_subclass?.id ?? null,
});

/** Leaves out the misses that are old enough to ask for again. */
const dropOldMisses = <Entry extends object>(saved: Readonly<Record<string, Entry>>): Readonly<Record<string, Entry>> =>
  Object.fromEntries(Object.entries(saved).filter(([, entry]) => !('miss' in entry) || (typeof entry.miss === 'number' && Date.now() / 1000 - entry.miss <= RETRY_AFTER)));

/** Asks for one ID, in each namespace until one has it. */
const lookUp = async <Body, Entry>(token: string, address: string, schema: z.ZodType<Body>, convert: (body: Body) => Entry): Promise<Entry | z.output<typeof missSchema>> => {
  for (const namespace of NAMESPACES) {
    const answer = await fetchBlizzard(token, { region: 'us', path: `/data/wow/${address}`, namespace }, schema);
    if (answer) return convert(answer.body);
  }
  return { miss: getSeconds() };
};

/** Asks for the unknown IDs one by one. What was answered before a request fails is kept. */
const lookUpNames = async ({ mobIds, itemIds }: UnknownIds, context: PipelineContext): Promise<{ readonly mobs: SavedMobs; readonly items: SavedItems }> => {
  const mobs: SavedMobs = {};
  const items: SavedItems = {};
  if (mobIds.length + itemIds.length === 0) return { mobs, items };
  const task = async (): Promise<void> => {
    const token = await fetchToken();
    for (const mobId of mobIds.slice(0, MOST_REQUESTS)) mobs[mobId] = await lookUp(token, `creature/${mobId}`, mobSchema, ({ name }) => listNames(name));
    for (const itemId of itemIds.slice(0, MOST_REQUESTS - Object.keys(mobs).length)) items[itemId] = await lookUp(token, `item/${itemId}`, itemSchema, convertItem);
  };
  await attempt(context, { task, consequence: 'The other new names wait for the next run', fallback: undefined });
  context.log(`Asked Blizzard for ${Object.keys(mobs).length} new mobs and ${Object.keys(items).length} new items`);
  return { mobs, items };
};

/** Finds the names of new mobs and items, and asks Blizzard for the ones that were never asked for. */
const findNewNames = async ({ mobIds, itemIds }: UnknownIds, context: PipelineContext): Promise<NewNames> => {
  const mobsFile = path.join(context.stateFolder, 'creatures.json');
  const itemsFile = path.join(context.stateFolder, 'items-api.json');
  const savedMobs = dropOldMisses(readOptionalData(mobsFile, savedMobsSchema) ?? {});
  const savedItems = dropOldMisses(readOptionalData(itemsFile, savedItemsSchema) ?? {});
  const found = await lookUpNames({ mobIds: mobIds.filter((mobId) => !(mobId in savedMobs)), itemIds: itemIds.filter((itemId) => !(itemId in savedItems)) }, context);
  const mobs = { ...savedMobs, ...found.mobs };
  const items = { ...savedItems, ...found.items };
  writeData(mobsFile, savedMobsSchema, mobs);
  writeData(itemsFile, savedItemsSchema, items);
  return {
    mobs: new Map(Object.entries(mobs).flatMap(([mobId, names]) => ('miss' in names ? [] : [[Number(mobId), names]]))),
    items: new Map(
      Object.entries(items).flatMap(([itemId, item]) => {
        if ('miss' in item) return [];
        const { n: names, q: quality, s: vendorPrice, b: binding, r: requiredLevel, c: classId, sc: subclassId } = item;
        return [[Number(itemId), { names, quality, vendorPrice, bindsOnPickup: binding === 1, requiredLevel, classId, subclassId }]];
      }),
    ),
  };
};

export { findNewNames };
export type { LocalizedNames, NewItem, NewNames, UnknownIds };
