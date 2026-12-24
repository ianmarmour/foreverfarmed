// Two days of prices and sales of one auction house, and the listings that the page shows from them.
import { z } from 'zod';
import { sumBy } from '../../domain/statistics.ts';
import { createTable } from '../../schema/codec.ts';
import type { HouseMarket, Listing } from '../../schema/market.ts';
import type { ItemPrice, Sale } from './snapshot.ts';

/** What happened to one item, with one entry for each of the history's times. */
interface ItemHistory {
  readonly prices: readonly (number | null)[];
  readonly unitsListed: readonly number[];
  readonly unitsSold: readonly number[];
  /** Copper paid for them. */
  readonly traded: readonly number[];
}

interface MarketHistory {
  /** When Blizzard published each snapshot, in Unix seconds. */
  readonly times: readonly number[];
  readonly items: ReadonlyMap<number, ItemHistory>;
  /** When an item that is not listed now was last listed, by item ID. */
  readonly lastSeen: ReadonlyMap<number, number>;
  /** The time of a snapshot that had none before it to compare sales with. */
  readonly firstTime: number | null;
}

/** What one snapshot adds to the history. */
interface MarketUpdate {
  readonly time: number;
  readonly prices: ReadonlyMap<number, ItemPrice>;
  /** What sold since the snapshot before it, or null when there is none. */
  readonly sales: ReadonlyMap<number, Sale> | null;
}

/** The entries of the history that daily sales are counted over. */
interface SalesWindow {
  readonly start: number;
  readonly seconds: number;
}

const DAY = 86_400;
const HOUR = 3600;
/** How many snapshots the history keeps. */
const POINTS = 48;
const EMPTY_HISTORY: MarketHistory = { times: [], items: new Map(), lastSeen: new Map(), firstTime: null };

const storedItem = z.tuple([z.array(z.number().nullable()), z.array(z.number()), z.array(z.number()), z.array(z.number())]);
const itemHistorySchema = z.codec(storedItem, z.custom<ItemHistory>(), {
  decode: ([prices, unitsListed, unitsSold, traded]): ItemHistory => ({ prices, unitsListed, unitsSold, traded }),
  encode: ({ prices, unitsListed, unitsSold, traded }): z.output<typeof storedItem> => [[...prices], [...unitsListed], [...unitsSold], [...traded]],
});
const storedHistory = z.strictObject({
  ts: z.array(z.number()),
  items: createTable(itemHistorySchema),
  gone: createTable(z.number()),
  first: z.number().optional(),
});
/** `state/<house>/hist.json.gz`. */
const marketHistorySchema = z.codec(storedHistory, z.custom<MarketHistory>(), {
  decode: ({ ts, items, gone, first }): MarketHistory => ({ times: ts, items, lastSeen: gone, firstTime: first ?? null }),
  encode: ({ times, items, lastSeen, firstTime }): z.output<typeof storedHistory> => ({
    ts: [...times],
    items,
    gone: lastSeen,
    ...(firstTime !== null && { first: firstTime }),
  }),
});

const createItemHistory = (points: number): ItemHistory => {
  const zeros = Array.from({ length: points }, () => 0);
  return { prices: zeros.map(() => null), unitsListed: zeros, unitsSold: zeros, traded: zeros };
};

const extendItem = (item: ItemHistory, price: ItemPrice | undefined, sale: Sale | undefined): ItemHistory => ({
  prices: [...item.prices, price?.average ?? null].slice(-POINTS),
  unitsListed: [...item.unitsListed, price?.unitsListed ?? 0].slice(-POINTS),
  unitsSold: [...item.unitsSold, sale?.units ?? 0].slice(-POINTS),
  traded: [...item.traded, Math.round(sale?.traded ?? 0)].slice(-POINTS),
});

/** Items that just disappeared were last seen in the snapshot before this one. */
const updateLastSeen = ({ times, items, lastSeen }: MarketHistory, { time, prices }: MarketUpdate): ReadonlyMap<number, number> => {
  const vanished = [...items].filter(([itemId, item]) => !prices.has(itemId) && typeof item.prices.at(-1) === 'number');
  const kept = [...lastSeen].filter(([itemId]) => !prices.has(itemId));
  return new Map([...kept, ...vanished.map(([itemId]): [number, number] => [itemId, times.at(-1) ?? time])]);
};

/** Adds a snapshot to the history, and drops the oldest one and the items that it was the last to hold. */
const extendHistory = (history: MarketHistory, update: MarketUpdate): MarketHistory => {
  const { time, prices, sales } = update;
  const itemIds = new Set([...history.items.keys(), ...prices.keys()]);
  const items = [...itemIds]
    .map((itemId): [number, ItemHistory] => {
      const item = history.items.get(itemId) ?? createItemHistory(history.times.length);
      return [itemId, extendItem(item, prices.get(itemId), sales?.get(itemId))];
    })
    .filter(([, item]) => item.unitsListed.some((units) => units > 0) || item.unitsSold.some((units) => units > 0));
  return {
    times: [...history.times, time].slice(-POINTS),
    items: new Map(items),
    lastSeen: updateLastSeen(history, update),
    firstTime: sales ? history.firstTime : time,
  };
};

/** The last 24 hours. Sales only count from the second snapshot on. */
const findSalesWindow = ({ times, firstTime }: MarketHistory): SalesWindow => {
  const latest = times.at(-1) ?? 0;
  const dayStart = times.findIndex((time) => latest - time <= DAY);
  const start = Math.max(1, dayStart, firstTime === null ? 0 : times.indexOf(firstTime) + 1);
  return { start, seconds: times.length > start ? latest - (times[start - 1] ?? 0) : 0 };
};

/** The place of the snapshot closest to 24 hours before the latest one. */
const findDayAgo = (times: readonly number[]): number => {
  const target = (times.at(-1) ?? 0) - DAY;
  const distances = times.map((time) => Math.abs(time - target));
  return Math.max(0, distances.indexOf(Math.min(...distances)));
};

const findChange = (price: number | undefined, earlier: number | null | undefined): number | null =>
  price !== undefined && earlier ? Number((((price - earlier) / earlier) * 100).toFixed(1)) : null;

/** What the page shows of each item, in the order of the item IDs. */
const createListings = (history: MarketHistory, prices: ReadonlyMap<number, ItemPrice>): readonly Listing[] => {
  const { start, seconds } = findSalesWindow(history);
  const dailyShare = seconds > 0 ? DAY / seconds : 0;
  const dayAgo = findDayAgo(history.times);
  const hasDayAgo = dayAgo < history.times.length - 1;
  return [...history.items]
    .toSorted(([first], [second]) => first - second)
    .map(([itemId, item]) => {
      const price = prices.get(itemId);
      return {
        itemId,
        price: price?.average ?? null,
        lowestPrice: price?.lowest ?? null,
        unitsListed: price?.unitsListed ?? 0,
        change: hasDayAgo ? findChange(price?.average, item.prices[dayAgo]) : null,
        unitsSoldPerDay: Math.round(sumBy(item.unitsSold.slice(start), (units) => units) * dailyShare),
        tradedPerDay: Math.round(sumBy(item.traded.slice(start), (copper) => copper) * dailyShare),
        priceHistory: item.prices,
        listedHistory: item.unitsListed,
        lastSeen: history.lastSeen.get(itemId) ?? null,
      };
    });
};

/** The part of a house's file that comes from its auctions alone. */
const createMarket = (history: MarketHistory, prices: ReadonlyMap<number, ItemPrice>): Omit<HouseMarket, 'mobValues' | 'spikes' | 'slowSellers' | 'lootHash'> => ({
  time: history.times.at(-1) ?? 0,
  comparedTime: history.times[findDayAgo(history.times)] ?? 0,
  salesHours: Math.round(findSalesWindow(history).seconds / HOUR),
  historyTimes: history.times,
  listings: createListings(history, prices),
});

export { EMPTY_HISTORY, createMarket, extendHistory, marketHistorySchema };
export type { ItemHistory, MarketHistory, MarketUpdate };
