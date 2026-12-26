// What a run of each dungeon earns with the player's settings.
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import { type DungeonContext, type DungeonFarm, type DungeonSettings, calculateDungeons } from '../../domain/dungeon.ts';
import { loadAllPools, loadDungeonCatalog } from '../files/data.ts';
import { type FarmChoice, createFarmsQuery, createMarketQuery } from '../mobs/farms.ts';

/** What the runs depend on. */
interface RunChoice {
  readonly houseKey: string | null;
  /** What the gold of each mob depends on. */
  readonly farmChoice: FarmChoice;
  readonly settings: DungeonSettings;
}

/** A run of every dungeon, and what they were worked out from. */
interface DungeonRuns {
  readonly context: DungeonContext;
  readonly farms: readonly DungeonFarm[];
}

const calculateRuns = async (client: QueryClient, { houseKey, farmChoice, settings }: RunChoice): Promise<DungeonRuns> => {
  const [catalog, { book }, farms, pools] = await Promise.all([
    loadDungeonCatalog(client),
    client.query(createMarketQuery(houseKey)),
    client.query(createFarmsQuery(houseKey, farmChoice)),
    settings.minimumChance > 0 ? loadAllPools(client) : null,
  ]);
  const context = { catalog, settings, book, farms: new Map(farms.map((farm) => [farm.mob.id, farm])), pools };
  return { context, farms: calculateDungeons(context) };
};

const createRunsQuery = (choice: RunChoice) => queryOptions({ queryKey: ['runs', choice], queryFn: ({ client }) => calculateRuns(client, choice) });

export { createRunsQuery };
export type { DungeonRuns };
