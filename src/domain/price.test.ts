import { describe, expect, it } from 'vitest';
import { createItem, createListing } from '../../tst/samples.ts';
import type { Item } from '../schema/item.ts';
import type { Listing } from '../schema/market.ts';
import { calculateEarnings, findSalePrice, findUnitPrice, findUsualPrice } from './price.ts';

const createBook = (item: Partial<Item> = {}, listing: Partial<Listing> = {}) => ({
  items: new Map([[1, createItem(item)]]),
  listings: new Map([[1, createListing(listing)]]),
});

describe('findSalePrice', () => {
  it('is known only for what sells', () => {
    expect([createListing(), createListing({ unitsSoldPerDay: 4 }), createListing({ price: null }), undefined].map(findSalePrice)).toEqual([950, null, null, null]);
  });
});

describe('findUnitPrice', () => {
  it('is what units sell for, less the cut of the auction house', () => {
    expect(findUnitPrice(createBook(), 1)).toBe(950);
  });

  it('never counts more than units really sold for', () => {
    expect(findUnitPrice(createBook({}, { price: 1_000_000 }), 1)).toBe(950);
  });

  it('never counts more than the price today', () => {
    expect(findUnitPrice(createBook({}, { price: 500 }), 1)).toBe(475);
  });

  it.each([
    ['a vendor pays more', { vendorPrice: 960 }, {}, 960],
    ['it hardly sells', {}, { unitsSoldPerDay: 4 }, 100],
    ['nobody lists it', {}, { price: null }, 100],
    ['vendors sell it without limit', { origin: 'vendor' }, {}, 100],
    ['it is poor', { quality: 'poor' }, {}, 100],
  ] as const)('is the vendor price when %s', (_, item, listing, price) => {
    expect(findUnitPrice(createBook(item, listing), 1)).toBe(price);
  });

  it('is nothing for an unknown item', () => {
    expect(findUnitPrice(createBook(), 2)).toBe(0);
  });
});

describe('calculateEarnings', () => {
  it('sells what a day takes at auction and the rest to a vendor', () => {
    expect(calculateEarnings(createBook(), 1, 150)).toEqual({ total: 100 * 950 + 50 * 100, fromAuctions: 95_000 });
  });
});

describe('findUsualPrice', () => {
  it('is the median of the known prices', () => {
    expect(findUsualPrice(createListing({ priceHistory: [900, null, 100, 200] }))).toBe(200);
  });

  it('is unknown without a history', () => {
    expect(findUsualPrice(createListing())).toBeNull();
  });
});
