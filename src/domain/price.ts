// What an item is worth on one auction house.
import type { Item } from '../schema/item.ts';
import type { Listing } from '../schema/market.ts';
import { findMedian } from './statistics.ts';

/** The items and what they sell for on one auction house, by item ID. */
interface PriceBook {
  readonly items: ReadonlyMap<number, Item>;
  readonly listings: ReadonlyMap<number, Listing>;
}

/** Copper that something earns. */
interface Earnings {
  readonly total: number;
  /** The part of `total` that comes from auctions. */
  readonly fromAuctions: number;
}

/** The auction house keeps 5% of each sale. */
const SELLER_SHARE = 0.95;
/** An item that sells less often than this in a day is only counted at its vendor price. */
const FEWEST_DAILY_SALES = 5;

/**
 * What a seller gets for one unit, or null when too few are sold to tell. It is what units really sold for, but never more
 * than today's price, so that one silly listing can't inflate it.
 */
const findSalePrice = (listing: Listing | undefined): number | null => {
  if (!listing?.price || listing.unitsSoldPerDay < FEWEST_DAILY_SALES) return null;
  return Math.min(listing.price, listing.tradedPerDay / listing.unitsSoldPerDay) * SELLER_SHARE;
};

/**
 * What a seller gets for one unit at auction, or null when a vendor pays as much. Poor items only count at the
 * vendor, and nobody pays more for something that vendors sell without limit.
 */
const findAuctionPrice = ({ items, listings }: PriceBook, itemId: number): number | null => {
  const item = items.get(itemId);
  const price = findSalePrice(listings.get(itemId));
  if (price === null) return null;
  if (item?.origin === 'vendor' || item?.quality === 'poor') return null;
  return price > (item?.vendorPrice ?? 0) ? price : null;
};

/** What one unit is worth, at auction or to a vendor. */
const findUnitPrice = (book: PriceBook, itemId: number): number => findAuctionPrice(book, itemId) ?? book.items.get(itemId)?.vendorPrice ?? 0;

/** What a number of units earn: at auction for as many as sell in a day, and at the vendor for the rest. */
const calculateEarnings = (book: PriceBook, itemId: number, units: number): Earnings => {
  const vendorPrice = book.items.get(itemId)?.vendorPrice ?? 0;
  const auctionPrice = findAuctionPrice(book, itemId);
  if (auctionPrice === null) return { total: units * vendorPrice, fromAuctions: 0 };
  const sold = Math.min(units, book.listings.get(itemId)?.unitsSoldPerDay ?? 0);
  const fromAuctions = sold * auctionPrice;
  return { total: fromAuctions + (units - sold) * vendorPrice, fromAuctions };
};

/** The median of an item's recent prices. */
const findUsualPrice = (listing: Listing): number | null => findMedian(listing.priceHistory.filter((price) => price !== null));

export { calculateEarnings, findAuctionPrice, findSalePrice, findUnitPrice, findUsualPrice };
export type { Earnings, PriceBook };
