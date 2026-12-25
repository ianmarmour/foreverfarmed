// The files of the site's data, each downloaded once.
import type { DungeonCatalog } from '../../domain/dungeon.ts';
import { iconSheetsSchema, lootVersionSchema, tooltipsSchema, translatedNamesSchema, zoneMapsSchema } from '../../schema/catalog.ts';
import { dungeonFloorsSchema, dungeonMapSchema } from '../../schema/dungeon-map.ts';
import { dungeonLootSchema, dungeonRunsSchema, dungeonsSchema, realExchangeSchema, recordedTimesSchema } from '../../schema/dungeon.ts';
import { type Profession, nodeCatalogSchema } from '../../schema/gathering.ts';
import { itemsSchema } from '../../schema/item.ts';
import { loopIndexSchema, loopPathsSchema } from '../../schema/loop.ts';
import { houseMarketSchema, metaSchema } from '../../schema/market.ts';
import { type LootPool, lootPoolsSchema, mobsSchema } from '../../schema/mob.ts';
import { pullTableSchema } from '../../schema/pull.ts';
import type { ForeignLanguage, Language } from '../text/languages.ts';
import { loadFile, loadOnce } from './load.ts';

/** How many files the tooltips of a language are split into. */
const TOOLTIP_FILES = 64;

const loadMeta = loadOnce(() => loadFile('meta.json', metaSchema));
const loadLootVersion = loadOnce(() => loadFile('loot/version.json', lootVersionSchema));
const loadItems = loadOnce(() => loadFile('loot/items.json', itemsSchema));
const loadMobs = loadOnce(() => loadFile('loot/mobs.json', mobsSchema));
const loadIcons = loadOnce(() => loadFile('icons.json', iconSheetsSchema));
const loadPulls = loadOnce(() => loadFile('fights.json', pullTableSchema));
const loadZoneMaps = loadOnce(() => loadFile('maps.json', zoneMapsSchema));
const loadTranslatedNames = loadOnce((language: ForeignLanguage) => loadFile(`loot/names/${language}.json`, translatedNamesSchema));

/** The prices of the auction house with this key. */
const loadHousePrices = loadOnce((houseKey: string) => loadFile(`h/${houseKey}.json`, houseMarketSchema));

const loadPoolFile = loadOnce((file: number) => loadFile(`loot/pool/${file}.json`, lootPoolsSchema));
const loadTooltipFile = loadOnce((path: string) => loadFile(path, tooltipsSchema));
/** Loads the tooltips of the items that share a file with this one. */
const loadTooltips = (language: Language, itemId: number) => loadTooltipFile(`tips/${language}/${itemId % TOOLTIP_FILES}.json`);

/** The loot pool of every mob, by mob ID. */
const loadAllPools = loadOnce(async (): Promise<ReadonlyMap<number, LootPool>> => {
  const { pools } = await loadLootVersion();
  const files = await Promise.all(Array.from({ length: pools }, (_, file) => loadPoolFile(file)));
  return new Map(files.flatMap((file) => [...file]));
});

const loadDungeonCatalog = loadOnce(async (): Promise<DungeonCatalog> => {
  const [dungeons, bossRuns, loot, recordedTimes, reals] = await Promise.all([
    loadFile('dungeons.json', dungeonsSchema),
    loadFile('dungeon-runs.json', dungeonRunsSchema),
    loadFile('dungeon-pools.json', dungeonLootSchema),
    loadFile('dungeon-times.json', recordedTimesSchema),
    loadFile('reals.json', realExchangeSchema),
  ]);
  return { dungeons, bossRuns, loot, recordedTimes, reals };
});
/** The route through a dungeon, by the name of its map. */
const loadDungeonMap = loadOnce((map: string) => loadFile(`dungeon-maps/${map}.json`, dungeonMapSchema));
const loadDungeonFloors = loadOnce((map: string) => loadFile(`dungeon-maps/${map}.floors.json`, dungeonFloorsSchema));

const LOOP_FOLDERS: Readonly<Record<Profession, string>> = { herbalism: 'routes', mining: 'routes/ore' };

const loadLoopIndex = loadOnce((profession: Profession) => loadFile(`${LOOP_FOLDERS[profession]}/index.json`, loopIndexSchema));
const loadLoopFile = loadOnce((path: string) => loadFile(path, loopPathsSchema));
/** The lines of a zone's loops, in the order of its `loops`. */
const loadLoopPaths = (profession: Profession, zoneId: number) => loadLoopFile(`${LOOP_FOLDERS[profession]}/${zoneId}.json`);
const loadNodes = loadOnce(() => loadFile('nodes.json', nodeCatalogSchema));

export {
  loadAllPools,
  loadDungeonCatalog,
  loadDungeonFloors,
  loadDungeonMap,
  loadHousePrices,
  loadIcons,
  loadItems,
  loadLoopIndex,
  loadLoopPaths,
  loadLootVersion,
  loadMeta,
  loadMobs,
  loadNodes,
  loadPoolFile,
  loadPulls,
  loadTooltips,
  loadTranslatedNames,
  loadZoneMaps,
};
