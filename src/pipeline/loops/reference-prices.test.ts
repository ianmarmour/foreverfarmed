import { describe, expect, it } from 'vitest';
import { createItem, createListing } from '../../../tst/samples.ts';
import { createPriceFinder } from './reference-prices.ts';

const createListings = (itemId: number, prices: readonly number[]) => prices.map((price) => createListing({ itemId, price, unitsSoldPerDay: 10, tradedPerDay: price * 10 }));

describe('createPriceFinder', () => {
  it('takes the middle of all auction houses', () => {
    const findPrice = createPriceFinder(createListings(1, [1000, 9000, 2000]), new Map([[1, createItem({ vendorPrice: 10 })]]));
    expect(findPrice(1)).toBe(1900);
  });

  it.each([
    ['a vendor pays more', createItem({ vendorPrice: 5000 }), 5000],
    ['vendors sell it without limit', createItem({ vendorPrice: 3, origin: 'vendor' }), 3],
  ])('takes the price of a vendor when %s', (_, item, expected) => {
    expect(createPriceFinder(createListings(1, [1000]), new Map([[1, item]]))(1)).toBe(expected);
  });

  it('is nothing for an item that nobody knows', () => {
    expect(createPriceFinder([], new Map())(7)).toBe(0);
  });
});
