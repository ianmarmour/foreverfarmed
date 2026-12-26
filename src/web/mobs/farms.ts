// What an hour of farming each mob earns on one auction house.
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import { type Farm, type FarmSettings, calculateFarm, learnTypicalMobs } from '../../domain/farm.ts';
import { totalValue, valueMob } from '../../domain/loot.ts';
import type { PriceBook } from '../../domain/price.ts';
import type { House, HouseMarket, KillValue, ValueWarning } from '../../schema/market.ts';
import type { Mob } from '../../schema/mob.ts';
import { createHousePricesQuery, itemsQuery, loadAllPools, lootVersionQuery, metaQuery, mobsQuery, pullsQuery } from '../files/data.ts';
import { EXPECTED_HOUSES, findHouse } from '../houses/houses.ts';

/** An auction house and its prices. */
interface Market {
  readonly house: House;
  readonly prices: HouseMarket;
  readonly book: PriceBook;
}

/** What a farm depends on, apart from the mob and the market. */
interface FarmChoice extends FarmSettings {
  /** Drops with a lower chance than this percentage don't count. */
  readonly minimumChance: number;
  readonly includesSkinning: boolean;
}

/** A mob's farm, and why its gold is less certain than another's. */
interface MobFarm extends Farm {
  /** Set when it is worth far more than usual right now. */
  readonly spike: ValueWarning | null;
  /** Set when most of its gold is drops that sell slowly. */
  readonly slowSeller: ValueWarning | null;
}

/** Asks the site for its auction houses. When it has new data since the last time, everything that the page has is out of date. */
const loadHouses = async (client: QueryClient): Promise<readonly House[]> => {
  const known = client.getQueryData(metaQuery.queryKey);
  const { generated, houses } = await client.query({ ...metaQuery, staleTime: 0 });
  if (known && known.generated !== generated) await client.invalidateQueries({ refetchType: 'none' });
  return houses;
};

const loadHouse = async (client: QueryClient, houseKey: string | null): Promise<Pick<Market, 'house' | 'prices'>> => {
  // The house is nearly always among the expected ones, so its prices load along with the list. If not, the list decides below.
  const expected = findHouse(EXPECTED_HOUSES, houseKey);
  if (expected) client.query(createHousePricesQuery(expected.key)).catch(() => null);
  const houses = await loadHouses(client);
  const house = findHouse(houses, houseKey);
  if (!house) throw new Error('No auction house has any data.');
  return { house, prices: await client.query(createHousePricesQuery(house.key)) };
};

const loadMarket = async (client: QueryClient, houseKey: string | null): Promise<Market> => {
  // The items start to load right away, but may turn out to be out of date once the house is here.
  client.query(itemsQuery).catch(() => null);
  const { house, prices } = await loadHouse(client, houseKey);
  const items = await client.query(itemsQuery);
  return { house, prices, book: { items, listings: new Map(prices.listings.map((listing) => [listing.itemId, listing])) } };
};

/** Creates the query for the market of an auction house, or of the first one when there is none with that key. */
const createMarketQuery = (houseKey: string | null) => queryOptions({ queryKey: ['market', houseKey], queryFn: ({ client }) => loadMarket(client, houseKey) });

/** What 100 kills of every mob earn. The market's file has it, unless a minimum chance leaves out some drops. */
const findKillValues = async (client: QueryClient, { prices, book }: Market, mobs: readonly Mob[], choice: FarmChoice): Promise<ReadonlyMap<number, KillValue>> => {
  const { minimumChance, includesSkinning } = choice;
  const { hash } = await client.query(lootVersionQuery);
  const pools = minimumChance > 0 ? await loadAllPools(client) : null;
  const known = new Map(pools === null && prices.lootHash === hash ? prices.mobValues.map((value) => [value.mobId, value]) : []);
  return new Map(
    mobs.map((mob) => {
      const pool = pools?.get(mob.id) ?? { drops: pools ? [] : mob.topDrops, skins: [] };
      return [mob.id, totalValue(known.get(mob.id) ?? valueMob(book, mob, pool, minimumChance), includesSkinning)];
    }),
  );
};

const calculateFarms = async (client: QueryClient, houseKey: string | null, choice: FarmChoice): Promise<readonly MobFarm[]> => {
  const loadMobs = () => Promise.all([client.query(mobsQuery), client.query(pullsQuery), client.query(lootVersionQuery)]);
  // The same goes for these.
  loadMobs().catch(() => null);
  const market = await client.query(createMarketQuery(houseKey));
  const [mobTable, pulls, { hash }] = await loadMobs();
  const mobs = [...mobTable.values()];
  const killValues = await findKillValues(client, market, mobs, choice);
  const context = { settings: choice, typical: learnTypicalMobs(mobs), pulls, killValues };
  const { spikes, slowSellers, lootHash } = market.prices;
  const isCurrent = lootHash === hash;
  return mobs
    .map((mob) => ({
      ...calculateFarm(mob, context),
      spike: (isCurrent && spikes.get(mob.id)) || null,
      slowSeller: (isCurrent && slowSellers.get(mob.id)) || null,
    }))
    .toSorted((first, second) => second.copperPerHour - first.copperPerHour || second.value.total - first.value.total);
};

/** Creates the query for what an hour of farming every mob earns on an auction house, the best first. */
const createFarmsQuery = (houseKey: string | null, choice: FarmChoice) =>
  queryOptions({ queryKey: ['farms', houseKey, choice], queryFn: ({ client }) => calculateFarms(client, houseKey, choice) });

export { createFarmsQuery, createMarketQuery };
export type { FarmChoice, Market, MobFarm };
