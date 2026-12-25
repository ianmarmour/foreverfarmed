// The files that are the same for every player, as hooks. Each suspends until its file is here.
import { use } from 'react';
import type { IconSheets, TooltipLine, ZoneMap } from '../../schema/catalog.ts';
import type { DungeonMap } from '../../schema/dungeon-map.ts';
import type { NodeCatalog, Profession } from '../../schema/gathering.ts';
import type { Item } from '../../schema/item.ts';
import type { LoopPath } from '../../schema/loop.ts';
import type { LootPool, Mob } from '../../schema/mob.ts';
import type { PullTable } from '../../schema/pull.ts';
import {
  loadDungeonMap,
  loadIcons,
  loadItems,
  loadLoopPaths,
  loadLootVersion,
  loadMeta,
  loadMobs,
  loadNodes,
  loadPoolFile,
  loadPulls,
  loadTooltips,
  loadZoneMaps,
} from '../files/data.ts';
import { loadOnce } from '../files/load.ts';
import type { Language } from '../text/languages.ts';

const EMPTY_POOL: LootPool = { drops: [], skins: [], spawnPoints: new Map() };

const loadMobTable = loadOnce(async (): Promise<ReadonlyMap<number, Mob>> => new Map((await loadMobs()).map((mob) => [mob.id, mob])));

/** Every item by ID. */
const useItems = (): ReadonlyMap<number, Item> => use(loadItems());
/** Every mob by ID. */
const useMobs = (): ReadonlyMap<number, Mob> => use(loadMobTable());
const useIcons = (): IconSheets => use(loadIcons());
const usePulls = (): PullTable => use(loadPulls());
/** The picture of each zone by its ID. */
const useZoneMaps = (): ReadonlyMap<number, ZoneMap> => use(loadZoneMaps());

/** The route through a dungeon, by the name of its map. */
const useDungeonMap = (map: string): DungeonMap => use(loadDungeonMap(map));

/** The lines of a zone's loops. */
const useLoopPaths = (profession: Profession, zoneId: number): readonly LoopPath[] => use(loadLoopPaths(profession, zoneId));
/** Every plant and vein, and where they grow. */
const useNodes = (): NodeCatalog => use(loadNodes());

/** Everything a mob gives, which is nothing when nobody has recorded any of it. */
const usePool = (mobId: number): LootPool => {
  const { pools } = use(loadLootVersion());
  return use(loadPoolFile(mobId % pools)).get(mobId) ?? EMPTY_POOL;
};

/** The lines of an item's tooltip in the game, or none when Blizzard has none. */
const useTooltip = (language: Language, itemId: number): readonly TooltipLine[] => use(loadTooltips(language, itemId)).get(itemId) ?? [];

/** The names of the item categories by key. */
const useCategoryNames = (): ReadonlyMap<string, string> => new Map(use(loadMeta()).categories.map(({ key, label }) => [key, label]));

export { useCategoryNames, useDungeonMap, useIcons, useItems, useLoopPaths, useMobs, useNodes, usePool, usePulls, useTooltip, useZoneMaps };
