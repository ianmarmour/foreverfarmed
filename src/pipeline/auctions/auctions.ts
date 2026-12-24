// Reads every WoW Forever auction house and writes `h/<house>.json` and `meta.json`. The previous snapshot and two days of
// history of each house are kept in the state folder.
import path from 'node:path';
import { z } from 'zod';
import { lootVersionSchema } from '../../schema/catalog.ts';
import { addUpKills } from '../../domain/loot.ts';
import { itemsSchema } from '../../schema/item.ts';
import { type Faction, type House, type HouseMarket, categoriesSchema, houseMarketSchema, metaSchema } from '../../schema/market.ts';
import { lootPoolsSchema, mobsSchema } from '../../schema/mob.ts';
import { type BlizzardAnswer, fetchBlizzard, fetchToken } from '../blizzard.ts';
import { readData, readOptionalData, writeData } from '../files.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { type HouseAuctions, type LootTables, createHouseMarket } from './house.ts';
import { auctionListSchema, createSnapshot } from './snapshot.ts';

/** An auction house as Blizzard lists it. */
interface HouseEntry {
  readonly region: string;
  readonly id: number;
  readonly name: string;
}

/** Every ruleset lists the same auction houses, so the first is enough. Blizzard needs the slash at the end of the index. */
const HOUSES_PATH = '/data/wow/ruleset/1/auctions/';
const houseListSchema = z.object({ auctions: z.array(z.object({ id: z.number(), name: z.string() })).default([]) });

/** Blizzard numbers the houses without saying which ruleset they belong to. This is what players have worked out. */
const RULESETS: ReadonlyMap<string, { readonly ruleset: string; readonly ids: readonly number[] }> = new Map([
  ['A', { ruleset: 'PvP', ids: [110, 113, 116] }],
  ['B', { ruleset: 'Normal', ids: [111, 114, 117] }],
  ['C', { ruleset: '?', ids: [112, 115, 118] }],
  ['D', { ruleset: 'Roleplay', ids: [119, 120, 121] }],
  ['E', { ruleset: 'Roleplay PvP', ids: [123, 124, 125] }],
]);
const FACTION_NAMES: readonly (readonly [RegExp, Faction])[] = [
  [/alliance/i, 'alliance'],
  [/horde/i, 'horde'],
  [/blackwater|neutral|goblin/i, 'neutral'],
];

const NO_LOOT = { drops: [], skins: [] };

const createKey = ({ region, id }: Pick<HouseEntry, 'region' | 'id'>): string => `${region}-${id}`;

const fetchHouses = async (token: string, region: string): Promise<readonly HouseEntry[]> => {
  const answer = await fetchBlizzard(token, { region, path: HOUSES_PATH, namespace: `dynamic-forever-${region}`, locale: 'en_US' }, houseListSchema);
  return (answer?.body.auctions ?? []).map(({ id, name }) => ({ region, id, name }));
};

/** The auctions of a house, or null for one that has none. Stackable items are in a list of their own. */
const fetchAuctions = async (token: string, { region, id }: HouseEntry): Promise<HouseAuctions | null> => {
  const fetchList = (path: string): Promise<BlizzardAnswer<z.output<typeof auctionListSchema>> | null> =>
    fetchBlizzard(token, { region, path, namespace: `dynamic-forever-${region}`, locale: 'en_US' }, auctionListSchema);
  const items = await fetchList(`${HOUSES_PATH}${id}`);
  if (!items?.body.auctions) return null;
  const commodities = await fetchList(`${HOUSES_PATH}${id}/commodities`);
  return {
    time: Math.floor(Math.max(items.modifiedAt, commodities?.modifiedAt ?? 0) / 1000),
    auctions: createSnapshot([...items.body.auctions, ...(commodities?.body.auctions ?? [])]),
  };
};

const describeHouse = (entry: HouseEntry, { time, listings }: HouseMarket): House => {
  const [group, { ruleset }] = [...RULESETS].find(([, { ids }]) => ids.includes(entry.id)) ?? ['?', { ruleset: '?' }];
  const faction = FACTION_NAMES.find(([pattern]) => pattern.test(entry.name))?.[1];
  if (!faction) throw new Error(`The faction of ${entry.name} is unknown.`);
  return { key: createKey(entry), region: entry.region, id: entry.id, faction, group, ruleset, ts: time, items: listings.filter(({ price }) => price !== null).length };
};

const readLootTables = (dataFolder: string): LootTables => {
  const folder = path.join(dataFolder, 'loot');
  const { hash, pools } = readData(path.join(folder, 'version.json'), lootVersionSchema);
  const chunks = Array.from({ length: pools }, (_, chunk) => readData(path.join(folder, `pool/${chunk}.json`), lootPoolsSchema));
  const poolOf = new Map(chunks.flatMap((chunk) => [...chunk]));
  return {
    items: readData(path.join(folder, 'items.json'), itemsSchema),
    mobs: readData(path.join(folder, 'mobs.json'), mobsSchema).map((mob) => ({ mob, kills: addUpKills(poolOf.get(mob.id) ?? NO_LOOT, 0) })),
    hash,
  };
};

/** Reads one house and writes its file. */
const updateHouse = async (token: string, entry: HouseEntry, tables: LootTables, context: PipelineContext): Promise<House | null> => {
  const current = await fetchAuctions(token, entry);
  if (!current) return null;
  const key = createKey(entry);
  const market = createHouseMarket(path.join(context.stateFolder, key), current, tables);
  writeData(path.join(context.dataFolder, 'h', `${key}.json`), houseMarketSchema, market);
  const house = describeHouse(entry, market);
  context.log(`${key} ${entry.name}: ${current.auctions.size} auctions, ${house.items} items, ${market.salesHours} h of sales`);
  return house;
};

/** Updates every house in turn. One that fails keeps what the last run had. */
const updateHouses = async (token: string, entries: readonly HouseEntry[], tables: LootTables, context: PipelineContext): Promise<readonly House[]> => {
  const lastRun = readOptionalData(path.join(context.dataFolder, 'meta.json'), metaSchema)?.houses ?? [];
  const houses: House[] = [];
  for (const entry of entries) {
    try {
      const house = await updateHouse(token, entry, tables, context);
      if (house) houses.push(house);
    } catch (error) {
      context.log(`${createKey(entry)} keeps its last prices: ${error instanceof Error ? error.message : String(error)}`);
      houses.push(...lastRun.filter(({ key }) => key === createKey(entry)));
    }
  }
  return houses.toSorted((first, second) => first.region.localeCompare(second.region) || first.id - second.id);
};

const updateAuctions = async (context: PipelineContext): Promise<void> => {
  const { dataFolder } = context;
  const tables = readLootTables(dataFolder);
  const { build, hash, forever } = readData(path.join(dataFolder, 'loot/version.json'), lootVersionSchema);
  const token = await fetchToken();
  const regions = (process.env.REGIONS ?? 'us,eu').split(/\s*,\s*/);
  const entries = await Promise.all(regions.map((region) => fetchHouses(token, region)));
  const houses = await updateHouses(token, entries.flat(), tables, context);
  if (houses.length === 0) throw new Error('Blizzard has no auction houses to read.');
  writeData(path.join(dataFolder, 'meta.json'), metaSchema, {
    generated: Math.floor(Date.now() / 1000),
    houses: [...houses],
    categories: readData(path.join(dataFolder, 'loot/categories.json'), categoriesSchema),
    loot: { build, hash, kills: forever.kills },
  });
};

const auctionsStep: PipelineStep = { name: 'auctions', run: updateAuctions };

export { auctionsStep };
