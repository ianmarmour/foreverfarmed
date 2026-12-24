// Works out one auction house's file: its prices, and what every mob is worth at them.
import path from 'node:path';
import { KILLS, type KillDrops, priceDrops, valueKills } from '../../domain/loot.ts';
import type { PriceBook } from '../../domain/price.ts';
import type { Item } from '../../schema/item.ts';
import type { HouseMarket, KillValue, MobValue, ValueWarning } from '../../schema/market.ts';
import type { Mob } from '../../schema/mob.ts';
import { readOptionalData, writeData } from '../files.ts';
import { EMPTY_HISTORY, type MarketHistory, createMarket, extendHistory, marketHistorySchema } from './history.ts';
import { type ItemPrice, type Snapshot, findPrices, findSales, savedSnapshotSchema } from './snapshot.ts';
import { createUsualBook, findSlowSeller, findSpike } from './warnings.ts';

/** The loot tables. */
interface LootTables {
  readonly items: ReadonlyMap<number, Item>;
  /** Every mob, with what 100 kills of it give. */
  readonly mobs: readonly { readonly mob: Mob; readonly kills: KillDrops }[];
  /** Tells one build of the tables from another. */
  readonly hash: string;
}

/** The auctions of one house as Blizzard just gave them. */
interface HouseAuctions {
  /** When Blizzard published them, in Unix seconds. */
  readonly time: number;
  readonly auctions: Snapshot;
}

const roundValue = (value: KillValue): KillValue => ({ ...value, total: Math.round(value.total), fromAuctions: Math.round(value.fromAuctions) });

const roundMob = ({ mobId, loot, skinning }: MobValue): MobValue => ({ mobId, loot: roundValue(loot), skinning: skinning && roundValue(skinning) });

/** The history with these auctions added, saved for the next run. It stays as it is when Blizzard has nothing new. */
const updateHistory = (folder: string, { time, auctions }: HouseAuctions, prices: ReadonlyMap<number, ItemPrice>): MarketHistory => {
  const historyFile = path.join(folder, 'hist.json.gz');
  const snapshotFile = path.join(folder, 'prev.json.gz');
  const history = readOptionalData(historyFile, marketHistorySchema) ?? EMPTY_HISTORY;
  if (time <= (history.times.at(-1) ?? 0)) return history;
  const previous = readOptionalData(snapshotFile, savedSnapshotSchema);
  const extended = extendHistory(history, { time, prices, sales: previous && findSales(previous.auctions, auctions, prices) });
  writeData(historyFile, marketHistorySchema, extended);
  writeData(snapshotFile, savedSnapshotSchema, { time, auctions });
  return extended;
};

/** What every mob is worth, and which of them to warn about. */
const valueMobs = (book: PriceBook, { mobs }: LootTables): Pick<HouseMarket, 'mobValues' | 'spikes' | 'slowSellers'> => {
  const usualBook = createUsualBook(book);
  const spikes = new Map<number, ValueWarning>();
  const slowSellers = new Map<number, ValueWarning>();
  const mobValues = mobs.map(({ mob, kills }) => {
    const drops = priceDrops(book, kills.drops);
    const value = valueKills(mob, drops, kills.withSkins && priceDrops(book, kills.withSkins));
    const priced = { drops, coin: mob.coin * KILLS, total: value.loot.total };
    const spike = findSpike(usualBook, priced);
    const slowSeller = findSlowSeller(book, priced);
    if (spike) spikes.set(mob.id, spike);
    if (slowSeller) slowSellers.set(mob.id, slowSeller);
    return roundMob(value);
  });
  return { mobValues, spikes, slowSellers };
};

const createHouseMarket = (folder: string, current: HouseAuctions, tables: LootTables): HouseMarket => {
  const prices = findPrices(current.auctions);
  const market = createMarket(updateHistory(folder, current, prices), prices);
  const book = { items: tables.items, listings: new Map(market.listings.map((listing) => [listing.itemId, listing])) };
  return { ...market, ...valueMobs(book, tables), lootHash: tables.hash };
};

export { createHouseMarket };
export type { HouseAuctions, LootTables };
