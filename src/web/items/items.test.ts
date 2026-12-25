import { describe, expect, it } from 'vitest';
import { createItem, createListing } from '../../../tst/samples.ts';
import { createNames } from '../text/names.ts';
import { describeStock, findListing, findPriceRange } from './listing.ts';
import { matchesItem } from './search.ts';

const LISTING = createListing({ itemId: 7 });
const BOOK = { items: new Map(), listings: new Map([[7, LISTING]]) };

describe('findListing', () => {
  it('finds what is listed', () => expect(findListing(BOOK, 7)).toBe(LISTING));
  it('has an empty listing for the rest', () => expect(findListing(BOOK, 8)).toMatchObject({ itemId: 8, price: null, unitsListed: 0, priceHistory: [] }));
});

it.each([
  [0, 0, '∞', 'endless'],
  [0, 10, 'sold out', 'soldOut'],
  [1, 100, '1h', 'short'],
  [50, 100, '12h', 'short'],
  [250, 100, '2.5d', 'usual'],
  [1234, 100, '12d', 'usual'],
])('with %i listed and %i sold a day, the stock lasts %s', (unitsListed, unitsSoldPerDay, text, kind) => {
  expect(describeStock({ unitsListed, unitsSoldPerDay })).toEqual({ text, kind });
});

describe('findPriceRange', () => {
  it('skips hours without a price', () => expect(findPriceRange({ priceHistory: [null, 30, 0, 10, 20] })).toEqual({ lowest: 10, highest: 30 }));
  it('is empty without prices', () => expect(findPriceRange({ priceHistory: [null] })).toEqual({ lowest: null, highest: null }));
});

describe('matchesItem', () => {
  const items = new Map([[1, createItem({ name: 'Pattern: Mooncloth Bag', category: 'recipe' })]]);
  const names = createNames('fr', items, { items: new Map([[1, 'Patron : Sac en étoffe lunaire']]), mobs: new Map() });

  it.each([
    ['recipe mooncloth', true],
    ['etoffe  sac', true],
    ['mooncloth boots', false],
  ])('answers %j with %j', (text, isMatch) => expect(matchesItem(1, text, items, names)).toBe(isMatch));
});
