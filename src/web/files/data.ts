// The files of the site's data as queries, which download each of them once.
import type { QueryClient } from '@tanstack/react-query';
import type { DungeonCatalog } from '../../domain/dungeon.ts';
import { iconSheetsSchema, lootVersionSchema, tooltipsSchema, translatedNamesSchema, zoneMapsSchema } from '../../schema/catalog.ts';
import { dungeonFloorsSchema, dungeonMapSchema } from '../../schema/dungeon-map.ts';
import { dungeonLootSchema, dungeonRunsSchema, dungeonsSchema, realExchangeSchema, recordedTimesSchema } from '../../schema/dungeon.ts';
import { type Profession, nodeCatalogSchema } from '../../schema/gathering.ts';
import { itemsSchema } from '../../schema/item.ts';
import { loopIndexSchema, loopPathsSchema } from '../../schema/loop.ts';
import { houseMarketSchema, metaSchema } from '../../schema/market.ts';
import { type LootPool, type Mob, lootPoolsSchema, mobsSchema } from '../../schema/mob.ts';
import { pullTableSchema } from '../../schema/pull.ts';
import type { ForeignLanguage, Language } from '../text/languages.ts';
import { createFileQuery } from './load.ts';

/** How many files the tooltips of a language are split into. */
const TOOLTIP_FILES = 64;
const LOOP_FOLDERS: Readonly<Record<Profession, string>> = { herbalism: 'routes', mining: 'routes/ore' };

const metaQuery = createFileQuery('meta.json', metaSchema);
const lootVersionQuery = createFileQuery('loot/version.json', lootVersionSchema);
const itemsQuery = createFileQuery('loot/items.json', itemsSchema);
/** Every mob, by mob ID. */
const mobsQuery = createFileQuery('loot/mobs.json', mobsSchema.transform((mobs): ReadonlyMap<number, Mob> => new Map(mobs.map((mob) => [mob.id, mob]))));
const iconsQuery = createFileQuery('icons.json', iconSheetsSchema);
const pullsQuery = createFileQuery('fights.json', pullTableSchema);
const zoneMapsQuery = createFileQuery('maps.json', zoneMapsSchema);
const nodesQuery = createFileQuery('nodes.json', nodeCatalogSchema);

/** The prices of the auction house with this key. */
const createHousePricesQuery = (houseKey: string) => createFileQuery(`h/${houseKey}.json`, houseMarketSchema);
const createTranslatedNamesQuery = (language: ForeignLanguage) => createFileQuery(`loot/names/${language}.json`, translatedNamesSchema);
/** The tooltips of the items that share a file with this one. */
const createTooltipsQuery = (language: Language, itemId: number) => createFileQuery(`tips/${language}/${itemId % TOOLTIP_FILES}.json`, tooltipsSchema);
/** One of the files that the loot pools are split into. */
const createPoolsQuery = (file: number) => createFileQuery(`loot/pool/${file}.json`, lootPoolsSchema);
/** The route through a dungeon, by the name of its map. */
const createDungeonMapQuery = (map: string) => createFileQuery(`dungeon-maps/${map}.json`, dungeonMapSchema);
const createDungeonFloorsQuery = (map: string) => createFileQuery(`dungeon-maps/${map}.floors.json`, dungeonFloorsSchema);
const createLoopIndexQuery = (profession: Profession) => createFileQuery(`${LOOP_FOLDERS[profession]}/index.json`, loopIndexSchema);
/** The lines of a zone's loops, in the order of its `loops`. */
const createLoopPathsQuery = (profession: Profession, zoneId: number) => createFileQuery(`${LOOP_FOLDERS[profession]}/${zoneId}.json`, loopPathsSchema);

/** Loads the loot pool of every mob, by mob ID. */
const loadAllPools = async (client: QueryClient): Promise<ReadonlyMap<number, LootPool>> => {
  const { pools } = await client.query(lootVersionQuery);
  const files = await Promise.all(Array.from({ length: pools }, (_, file) => client.query(createPoolsQuery(file))));
  return new Map(files.flatMap((file) => [...file]));
};

const loadDungeonCatalog = async (client: QueryClient): Promise<DungeonCatalog> => {
  const [dungeons, bossRuns, loot, recordedTimes, reals] = await Promise.all([
    client.query(createFileQuery('dungeons.json', dungeonsSchema)),
    client.query(createFileQuery('dungeon-runs.json', dungeonRunsSchema)),
    client.query(createFileQuery('dungeon-pools.json', dungeonLootSchema)),
    client.query(createFileQuery('dungeon-times.json', recordedTimesSchema)),
    client.query(createFileQuery('reals.json', realExchangeSchema)),
  ]);
  return { dungeons, bossRuns, loot, recordedTimes, reals };
};

export {
  createDungeonFloorsQuery,
  createDungeonMapQuery,
  createHousePricesQuery,
  createLoopIndexQuery,
  createLoopPathsQuery,
  createPoolsQuery,
  createTooltipsQuery,
  createTranslatedNamesQuery,
  iconsQuery,
  itemsQuery,
  loadAllPools,
  loadDungeonCatalog,
  lootVersionQuery,
  metaQuery,
  mobsQuery,
  nodesQuery,
  pullsQuery,
  zoneMapsQuery,
};
