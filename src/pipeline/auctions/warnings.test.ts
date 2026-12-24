import { describe, expect, it } from 'vitest';
import { createItem, createListing } from '../../../tst/samples.ts';
import { priceDrops } from '../../domain/loot.ts';
import type { PriceBook } from '../../domain/price.ts';
import type { Listing } from '../../schema/market.ts';
import { type PricedMob, createUsualBook, findSlowSeller, findSpike } from './warnings.ts';

const CLOTH = 1;
const SWORD = 2;

const createBook = (sword: Partial<Listing>): PriceBook => ({
  items: new Map([[CLOTH, createItem()], [SWORD, createItem()]]),
  listings: new Map([[CLOTH, createListing()], [SWORD, createListing({ itemId: SWORD, ...sword })]]),
});

const createPricedMob = (book: PriceBook, coin = 0): PricedMob => {
  const drops = priceDrops(book, [{ itemId: CLOTH, units: 10, chance: 10 }, { itemId: SWORD, units: 10, chance: 10 }]);
  return { drops, coin, total: coin + drops.reduce((total, { earnings }) => total + earnings.total, 0) };
};

describe('findSpike', () => {
  const spiked = createBook({ price: 5000, tradedPerDay: 500_000, priceHistory: Array.from({ length: 24 }, () => 1000) });

  it('names the drop whose price jumped', () => {
    expect(findSpike(createUsualBook(spiked), createPricedMob(spiked))).toEqual({ amount: 3, itemId: SWORD });
  });

  it('is null when most of the gold is coin', () => {
    expect(findSpike(createUsualBook(spiked), createPricedMob(spiked, 1_000_000))).toBeNull();
  });

  it('is null for an item with less than a day of prices', () => {
    const recent = createBook({ price: 5000, tradedPerDay: 500_000, priceHistory: [1000, null, 1000] });

    expect(findSpike(createUsualBook(recent), createPricedMob(recent))).toBeNull();
  });
});

describe('findSlowSeller', () => {
  it('names the drop that sells slowly and makes most of the gold', () => {
    const slow = createBook({ price: 5000, unitsSoldPerDay: 10, tradedPerDay: 50_000 });

    expect(findSlowSeller(slow, createPricedMob(slow))).toEqual({ amount: 83, itemId: SWORD });
  });

  it('is null when the slow drops make little', () => {
    const cheap = createBook({ price: 200, unitsSoldPerDay: 10, tradedPerDay: 2000 });

    expect(findSlowSeller(cheap, createPricedMob(cheap))).toBeNull();
  });
});
