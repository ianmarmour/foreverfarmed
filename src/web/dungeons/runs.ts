// What a run of each dungeon earns with the player's settings.
import { type DungeonContext, type DungeonFarm, type DungeonSettings, calculateDungeons } from '../../domain/dungeon.ts';
import { loadAllPools, loadDungeonCatalog } from '../files/data.ts';
import type { Market, MobFarm } from '../mobs/farms.ts';

/** A run of every dungeon, and what they were worked out from. */
interface DungeonRuns {
  readonly context: DungeonContext;
  readonly farms: readonly DungeonFarm[];
}

const calculateRuns = async (market: Promise<Market>, mobFarms: Promise<readonly MobFarm[]>, settings: DungeonSettings): Promise<DungeonRuns> => {
  const [catalog, { book }, farms, pools] = await Promise.all([
    loadDungeonCatalog(),
    market,
    mobFarms,
    settings.minimumChance > 0 ? loadAllPools() : null,
  ]);
  const context = { catalog, settings, book, farms: new Map(farms.map((farm) => [farm.mob.id, farm])), pools };
  return { context, farms: calculateDungeons(context) };
};

export { calculateRuns };
export type { DungeonRuns };
