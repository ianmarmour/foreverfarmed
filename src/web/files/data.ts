// The files of the site's data, each downloaded once.
import { iconSheetsSchema, lootVersionSchema, translatedNamesSchema } from '../../schema/catalog.ts';
import { itemsSchema } from '../../schema/item.ts';
import { houseMarketSchema, metaSchema } from '../../schema/market.ts';
import { type LootPool, lootPoolsSchema, mobsSchema } from '../../schema/mob.ts';
import { pullTableSchema } from '../../schema/pull.ts';
import type { ForeignLanguage } from '../text/languages.ts';
import { loadFile, loadOnce } from './load.ts';

const loadMeta = loadOnce(() => loadFile('meta.json', metaSchema));
const loadLootVersion = loadOnce(() => loadFile('loot/version.json', lootVersionSchema));
const loadItems = loadOnce(() => loadFile('loot/items.json', itemsSchema));
const loadMobs = loadOnce(() => loadFile('loot/mobs.json', mobsSchema));
const loadIcons = loadOnce(() => loadFile('icons.json', iconSheetsSchema));
const loadPulls = loadOnce(() => loadFile('fights.json', pullTableSchema));
const loadTranslatedNames = loadOnce((language: ForeignLanguage) => loadFile(`loot/names/${language}.json`, translatedNamesSchema));

/** The prices of the auction house with this key. */
const loadHousePrices = loadOnce((houseKey: string) => loadFile(`h/${houseKey}.json`, houseMarketSchema));

const loadPoolFile = loadOnce((file: number) => loadFile(`loot/pool/${file}.json`, lootPoolsSchema));

/** The loot pool of every mob, by mob ID. */
const loadAllPools = loadOnce(async (): Promise<ReadonlyMap<number, LootPool>> => {
  const { pools } = await loadLootVersion();
  const files = await Promise.all(Array.from({ length: pools }, (_, file) => loadPoolFile(file)));
  return new Map(files.flatMap((file) => [...file]));
});

export { loadAllPools, loadHousePrices, loadIcons, loadItems, loadLootVersion, loadMeta, loadMobs, loadPoolFile, loadPulls, loadTranslatedNames };
