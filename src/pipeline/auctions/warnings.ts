// Finds the mobs whose gold per hour rests on one unusual drop.
import type { PricedDrop } from '../../domain/loot.ts';
import { type PriceBook, calculateEarnings, findUsualPrice } from '../../domain/price.ts';
import { sumBy } from '../../domain/statistics.ts';
import type { Listing, ValueWarning } from '../../schema/market.ts';

/** What 100 kills of a mob give and earn today. */
interface PricedMob {
  readonly drops: readonly PricedDrop[];
  /** Copper that they give as coin. */
  readonly coin: number;
  readonly total: number;
}

/** A mob has a spike when today's prices make it worth this many times its value at usual prices. */
const SPIKE = 1.5;
/** An item needs this many known prices to have a usual one. */
const FEWEST_PRICES = 24;
/** An item sells slowly below this many units a day. */
const SLOW_SALES = 20;
/** The share of a mob's gold that has to come from slow sellers. */
const SLOW_SHARE = 0.5;

const findUsualListing = (listing: Listing): Listing => {
  const known = listing.priceHistory.filter((price) => price !== null).length;
  return listing.price && known >= FEWEST_PRICES ? { ...listing, price: findUsualPrice(listing) } : listing;
};

/** The same book with each item at the median of its recent prices. */
const createUsualBook = ({ items, listings }: PriceBook): PriceBook => ({
  items,
  listings: new Map([...listings].map(([itemId, listing]) => [itemId, findUsualListing(listing)])),
});

/** The drop that makes a mob worth far more today than usual, or null when it isn't. */
const findSpike = (usual: PriceBook, { drops, coin, total }: PricedMob): ValueWarning | null => {
  let usualTotal = coin;
  let top = { itemId: 0, gain: 0 };
  for (const { drop, earnings } of drops) {
    const usualValue = calculateEarnings(usual, drop.itemId, drop.units).total;
    usualTotal += usualValue;
    if (earnings.total - usualValue > top.gain) top = { itemId: drop.itemId, gain: earnings.total - usualValue };
  }
  const isSpike = usualTotal > 0 && total / usualTotal >= SPIKE && top.gain > 0;
  return isSpike ? { amount: Math.round((total / usualTotal) * 10) / 10, itemId: top.itemId } : null;
};

/** The slow seller that a mob's gold rests on most, or null when most of its gold sells well. */
const findSlowSeller = (book: PriceBook, { drops, total }: PricedMob): ValueWarning | null => {
  const slow = drops.filter(({ drop, earnings }) => earnings.fromAuctions > 0 && (book.listings.get(drop.itemId)?.unitsSoldPerDay ?? 0) < SLOW_SALES);
  const share = sumBy(slow, ({ earnings }) => earnings.fromAuctions) / total;
  const [top] = slow.toSorted((first, second) => second.earnings.fromAuctions - first.earnings.fromAuctions);
  return top && share >= SLOW_SHARE ? { amount: Math.round(share * 100), itemId: top.drop.itemId } : null;
};

export { createUsualBook, findSlowSeller, findSpike };
export type { PricedMob };
