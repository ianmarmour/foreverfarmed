// What an hour of farming each mob earns on one auction house.
import { type Farm, type FarmSettings, calculateFarm, learnTypicalMobs } from '../../domain/farm.ts';
import { totalValue, valueMob } from '../../domain/loot.ts';
import type { PriceBook } from '../../domain/price.ts';
import type { House, HouseMarket, KillValue, ValueWarning } from '../../schema/market.ts';
import type { Mob } from '../../schema/mob.ts';
import { loadAllPools, loadHousePrices, loadItems, loadLootVersion, loadMeta, loadMobs, loadPulls } from '../files/data.ts';
import { loadOnce } from '../files/load.ts';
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

const loadHouse = async (houseKey: string | null): Promise<Pick<Market, 'house' | 'prices'>> => {
  // The house is nearly always among the expected ones, so its prices load along with the list. If not, the list decides below.
  const expected = findHouse(EXPECTED_HOUSES, houseKey);
  if (expected) loadHousePrices(expected.key).catch(() => null);
  const { houses } = await loadMeta();
  const house = findHouse(houses, houseKey);
  if (!house) throw new Error('No auction house has any data.');
  return { house, prices: await loadHousePrices(house.key) };
};

/** Loads the market of an auction house, or of the first one when there is none with that key. */
const loadMarket = loadOnce(async (houseKey: string | null): Promise<Market> => {
  const [{ house, prices }, items] = await Promise.all([loadHouse(houseKey), loadItems()]);
  return { house, prices, book: { items, listings: new Map(prices.listings.map((listing) => [listing.itemId, listing])) } };
});

/** What 100 kills of every mob earn. The market's file has it, unless a minimum chance leaves out some drops. */
const findKillValues = async ({ prices, book }: Market, mobs: readonly Mob[], choice: FarmChoice): Promise<ReadonlyMap<number, KillValue>> => {
  const { minimumChance, includesSkinning } = choice;
  const { hash } = await loadLootVersion();
  const pools = minimumChance > 0 ? await loadAllPools() : null;
  const known = new Map(pools === null && prices.lootHash === hash ? prices.mobValues.map((value) => [value.mobId, value]) : []);
  return new Map(
    mobs.map((mob) => {
      const pool = pools?.get(mob.id) ?? { drops: pools ? [] : mob.topDrops, skins: [] };
      return [mob.id, totalValue(known.get(mob.id) ?? valueMob(book, mob, pool, minimumChance), includesSkinning)];
    }),
  );
};

/** What an hour of farming every mob earns, the best first. It loads the mobs while the market is still on its way. */
const calculateFarms = async (marketLoad: Promise<Market>, choice: FarmChoice): Promise<readonly MobFarm[]> => {
  const [market, mobs, pulls, { hash }] = await Promise.all([marketLoad, loadMobs(), loadPulls(), loadLootVersion()]);
  const killValues = await findKillValues(market, mobs, choice);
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

export { calculateFarms, loadMarket };
export type { FarmChoice, Market, MobFarm };
