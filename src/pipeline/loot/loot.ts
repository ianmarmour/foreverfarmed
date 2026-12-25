// Writes the loot tables of WoW Forever: every item and mob, the full loot pool of each mob, and the names in every language.
//
// A mob's pool is every item that any source has for it and that is still in the game. The rates come from what players
// recorded in WoW Forever, pulled toward those of the 1.12 game while few corpses are recorded.
import path from 'node:path';
import { sumBy } from '../../domain/statistics.ts';
import { type LootVersion, lootVersionSchema, translatedNamesSchema } from '../../schema/catalog.ts';
import { itemsSchema } from '../../schema/item.ts';
import { categoriesSchema } from '../../schema/market.ts';
import { type LootPool, type Mob, lootPoolsSchema, mobsSchema } from '../../schema/mob.ts';
import { countTo } from '../requests/batch.ts';
import { readOptionalData, writeData } from '../files.ts';
import { readClientTable } from '../sources/client-tables.ts';
import { parseDungeonGuide, readDungeonNames, readDungeonText } from '../sources/dungeon-guide.ts';
import { LOCALES } from '../sources/languages.ts';
import { readQuestieNames } from '../sources/questie.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { readNumber } from '../table.ts';
import { listAreas } from './areas.ts';
import { CATEGORIES } from './items/categories.ts';
import { createFingerprint } from './fingerprint.ts';
import { markRaids, nameMobs, placeByLoot, placeByRecorders } from './instances.ts';
import { type ItemBook, createItemBook } from './items/item-book.ts';
import { listGatherSources, listMobSources } from './items/item-sources.ts';
import { createItems } from './items/items.ts';
import { createMobs } from './mobs.ts';
import { type KnownNpc, mergeNpcs } from './npcs.ts';
import { type PlaceFinder, createPlaceFinder } from './places.ts';
import { type MobLoot, createMobLoot } from './pools/pools.ts';
import { createRecordings } from './pools/recordings.ts';
import { type LootSources, listInputs, readLootSources } from './sources.ts';
import { translateNames } from './translations.ts';

/** Raise it when a change of the rules gives other tables. They are then made again. */
const LOOT_VERSION = 2;
/** How many files the loot pools are split into. */
const POOL_FILES = 64;
const NOBODY: ReadonlySet<string> = new Set();
const MOST_PERCENT = 100;

const createPools = (sources: LootSources, book: ItemBook, npcs: ReadonlyMap<number, KnownNpc>): ReadonlyMap<number, MobLoot> => {
  const { world, dropTables, pages, items, findings } = sources;
  const { mobs: recorded, questItemIds } = dropTables;
  const recordings = createRecordings({ recorded, pages: pages.npcs, world, npcs, questItemIds, findClass: book.findClass });
  return createMobLoot({ book, recordings, recorded, pages: pages.npcs, world, questieItems: items, findings, questItemIds });
};

/** Finds the place of every mob with loot, in the order of their IDs. */
const placeMobs = (mobs: readonly Mob[], loot: ReadonlyMap<number, MobLoot>, sources: LootSources, places: PlaceFinder): readonly Mob[] => {
  const findRecorders = (mobId: number): ReadonlySet<string> => sources.dropTables.mobs.get(mobId)?.recorders ?? NOBODY;
  const byLoot = placeByLoot(mobs, (mobId) => loot.get(mobId)?.drops ?? []);
  const byRecorders = placeByRecorders(byLoot, { findRecorders, outdoorZones: places.outdoorZones });
  return markRaids(nameMobs(byRecorders)).toSorted((first, second) => first.id - second.id);
};

const createLootPool = ({ drops, skins }: Pick<MobLoot, 'drops' | 'skins'>, npc: KnownNpc | undefined): LootPool => {
  const isOnMap = (value: number): boolean => value >= 0 && value <= MOST_PERCENT;
  const points = [...(npc?.spawns ?? [])].map(([zoneId, spawns]) => [zoneId, spawns.filter(({ x, y }) => isOnMap(x) && isOnMap(y))] as const);
  return { drops, skins, spawnPoints: new Map(points.filter(([, spawns]) => spawns.length > 0)) };
};

const writeNames = async (sources: LootSources, items: ReturnType<typeof createItems>, mobs: readonly Mob[], context: PipelineContext): Promise<void> => {
  for (const [language, locale] of LOCALES) {
    const clientItems = new Map(readClientTable(sources.tables, 'ItemSparse', { locale, columns: ['ID', 'Display_lang'] }).map((row) => [readNumber(row, 'ID'), row.Display_lang ?? '']));
    const questieItems = await readQuestieNames('item', locale, context);
    const questieMobs = await readQuestieNames('npc', locale, context);
    const names = translateNames(items, mobs, { language, clientItems, questieItems, questieMobs, newNames: sources.newNames });
    writeData(path.join(context.dataFolder, `loot/names/${language}.json`), translatedNamesSchema, names);
  }
};

const createVersion = (hash: string, { tables, dropTables, findings }: LootSources, loot: ReadonlyMap<number, MobLoot>): LootVersion => {
  const recordings = [...loot.values()].flatMap(({ recording }) => (recording ? [recording] : []));
  return {
    hash,
    build: `Forever ${tables.build}`,
    builtAt: Math.floor(Date.now() / 1000),
    pools: POOL_FILES,
    forever: { kills: sumBy(recordings, ({ corpses }) => corpses), mobs: recordings.length, submissions: dropTables.submissions, recordedUntil: dropTables.builtAt },
    sources: [
      { title: 'WoW Forever client data', repo: 'https://wago.tools', rev: tables.build },
      { title: 'Forever Drop Tables contributors', repo: 'https://github.com/valcheffnet/DropTables', licence: 'CC BY-SA 4.0' },
      { title: 'EG Link, data from Efficient Games', repo: 'https://github.com/JIVESCORP/eg-link-output-wowf', licence: 'CC BY 4.0' },
      { title: 'QuestieDB (Forever)', repo: 'https://github.com/Questie/QuestieDB', licence: 'GPL-3.0' },
      { title: 'AllTheThings (WoW Forever)', repo: 'https://github.com/ATTWoWAddon/AllTheThings', licence: 'MIT', rev: findings.commit.slice(0, 7) },
      { title: 'CMaNGOS classic-db', repo: 'https://github.com/cmangos/classic-db', licence: 'GPL-3.0' },
    ],
  };
};

const writeTables = async (hash: string, sources: LootSources, context: PipelineContext): Promise<void> => {
  const { tables, itemTables, dropTables, items: questieItems, objects, findings, pages, world, newNames } = sources;
  const folder = path.join(context.dataFolder, 'loot');
  const areas = listAreas(readClientTable(tables, 'AreaTable'));
  const npcs = mergeNpcs(sources.npcs, sources.norgannon);
  const book = createItemBook({ tables: itemTables, classicItems: world.items, questieItems, newItems: newNames.items, neverMade: findings.neverMade });
  const loot = createPools(sources, book, npcs);
  const known = { npcs, creatures: world.creatures, recorded: dropTables.mobs, findings };
  const places = createPlaceFinder({ ...known, areas, maps: readClientTable(tables, 'UiMap'), listBosses: (instance) => parseDungeonGuide(readDungeonText(instance, context), () => null).bossIds });
  const rows = createMobs({ ...known, questie: sources.npcs, norgannon: sources.norgannon, pages: pages.npcs, newNames, dungeonNames: readDungeonNames(context), findPlace: places.find }, loot);
  const mobs = placeMobs(rows, loot, sources, places);
  const found = [...listMobSources(mobs, loot), ...listGatherSources({ world, objects, questieItems, locks: readClientTable(tables, 'Lock'), recorded: pages.objects, areas })];
  const items = createItems({ book, world, questieItems, found });

  writeData(path.join(folder, 'items.json'), itemsSchema, items);
  writeData(path.join(folder, 'mobs.json'), mobsSchema, [...mobs]);
  writeData(path.join(folder, 'categories.json'), categoriesSchema, [...CATEGORIES]);
  const pools = mobs.map(({ id }): [number, LootPool] => [id, createLootPool(loot.get(id) ?? { drops: [], skins: [] }, npcs.get(id))]);
  const files = Map.groupBy(pools, ([mobId]) => mobId % POOL_FILES);
  for (const file of countTo(POOL_FILES)) writeData(path.join(folder, `pool/${file}.json`), lootPoolsSchema, new Map(files.get(file)));
  await writeNames(sources, items, mobs, context);
  // The version comes last, so that a run that stops halfway is done again.
  writeData(path.join(folder, 'version.json'), lootVersionSchema, createVersion(hash, sources, loot));
  context.log(`${mobs.length} mobs with ${sumBy(mobs, ({ dropCount }) => dropCount)} drops, of which ${mobs.filter(({ isNew }) => isNew).length} are new in WoW Forever`);
  context.log(`${items.size} items`);
};

const writeLoot = async (context: PipelineContext): Promise<void> => {
  const sources = await readLootSources(context);
  const hash = createFingerprint(listInputs(sources.tables, context), LOOT_VERSION);
  const last = readOptionalData(path.join(context.dataFolder, 'loot/version.json'), lootVersionSchema);
  if (last?.hash === hash) {
    context.log('Nothing changed since the last run');
    return;
  }
  await writeTables(hash, sources, context);
};

const lootStep: PipelineStep = { name: 'loot', run: writeLoot };

export { lootStep };
