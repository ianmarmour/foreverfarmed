// The files that are the same for every player, as hooks. Each suspends until its file is here.
import { useSuspenseQuery } from '@tanstack/react-query';
import type { TooltipLine, ZoneMap } from '../../schema/catalog.ts';
import type { DungeonMap } from '../../schema/dungeon-map.ts';
import type { NodeCatalog, Profession } from '../../schema/gathering.ts';
import type { LoopPath } from '../../schema/loop.ts';
import type { LootPool, Mob } from '../../schema/mob.ts';
import {
  createDungeonMapQuery,
  createLoopPathsQuery,
  createPoolsQuery,
  createTooltipsQuery,
  lootVersionQuery,
  metaQuery,
  mobsQuery,
  nodesQuery,
  zoneMapsQuery,
} from '../files/data.ts';
import type { Language } from '../text/languages.ts';

const EMPTY_POOL: LootPool = { drops: [], skins: [], spawnPoints: new Map() };

/** Every mob by ID. */
const useMobs = (): ReadonlyMap<number, Mob> => useSuspenseQuery(mobsQuery).data;
/** The picture of each zone by its ID. */
const useZoneMaps = (): ReadonlyMap<number, ZoneMap> => useSuspenseQuery(zoneMapsQuery).data;

/** The route through a dungeon, by the name of its map. */
const useDungeonMap = (map: string): DungeonMap => useSuspenseQuery(createDungeonMapQuery(map)).data;

/** The lines of a zone's loops. */
const useLoopPaths = (profession: Profession, zoneId: number): readonly LoopPath[] => useSuspenseQuery(createLoopPathsQuery(profession, zoneId)).data;
/** Every plant and vein, and where they grow. */
const useNodes = (): NodeCatalog => useSuspenseQuery(nodesQuery).data;

/** Everything a mob gives, which is nothing when nobody has recorded any of it. */
const usePool = (mobId: number): LootPool => {
  const { pools } = useSuspenseQuery(lootVersionQuery).data;
  return useSuspenseQuery(createPoolsQuery(mobId % pools)).data.get(mobId) ?? EMPTY_POOL;
};

/** The lines of an item's tooltip in the game, or none when Blizzard has none. */
const useTooltip = (language: Language, itemId: number): readonly TooltipLine[] => useSuspenseQuery(createTooltipsQuery(language, itemId)).data.get(itemId) ?? [];

/** The names of the item categories by key. */
const useCategoryNames = (): ReadonlyMap<string, string> => new Map(useSuspenseQuery(metaQuery).data.categories.map(({ key, label }) => [key, label]));

export { useCategoryNames, useDungeonMap, useLoopPaths, useMobs, useNodes, usePool, useTooltip, useZoneMaps };
