import type { PriceBook } from '../../domain/price.ts';
import type { Listing } from '../../schema/market.ts';

/** How long the listed units last, and whether that is short or long. */
interface StockText {
  readonly text: string;
  readonly kind: 'soldOut' | 'short' | 'usual' | 'endless';
}

const HOURS = 24;
const FEW_DAYS = 10;

/** An item's listing on an auction house, or an empty one when nobody has listed it there lately. */
const findListing = ({ listings }: PriceBook, itemId: number): Listing =>
  listings.get(itemId) ?? {
    itemId,
    price: null,
    lowestPrice: null,
    unitsListed: 0,
    change: null,
    unitsSoldPerDay: 0,
    tradedPerDay: 0,
    priceHistory: [],
    listedHistory: [],
    lastSeen: null,
  };

/** How long the units that are listed last at the pace they sell at. */
const describeStock = ({ unitsListed, unitsSoldPerDay }: Pick<Listing, 'unitsListed' | 'unitsSoldPerDay'>): StockText => {
  if (unitsSoldPerDay <= 0) return { text: '∞', kind: 'endless' };
  if (unitsListed === 0) return { text: 'sold out', kind: 'soldOut' };
  const days = unitsListed / unitsSoldPerDay;
  if (days < 1) return { text: `${Math.max(1, Math.round(days * HOURS))}h`, kind: 'short' };
  return { text: `${days < FEW_DAYS ? days.toFixed(1) : Math.round(days)}d`, kind: 'usual' };
};

/** The lowest and highest of an item's recent prices, or nulls when it has none. */
const findPriceRange = ({ priceHistory }: Pick<Listing, 'priceHistory'>): { readonly lowest: number | null; readonly highest: number | null } => {
  const prices = priceHistory.filter((price) => price !== null && price > 0).map(Number);
  return prices.length > 0 ? { lowest: Math.min(...prices), highest: Math.max(...prices) } : { lowest: null, highest: null };
};

export { describeStock, findListing, findPriceRange };
export type { StockText };
