import { describe, expect, it } from 'vitest';
import { CATEGORIES, type CategoryFacts, findCategory } from './categories.ts';
import { createItemBook } from './item-book.ts';

const classic = { name: 'Old Sword', vendorPrice: 5, bindsOnPickup: true, classId: 2, subclassId: 7, quality: 3, stackSize: 1 };
const book = createItemBook({
  tables: {
    items: [{ ID: '1', ClassID: '7', SubclassID: '5', IconFileDataID: '99' }, { ID: '2', ClassID: '4', SubclassID: '1', IconFileDataID: '0' }, { ID: '5', IconFileDataID: '0' }],
    details: [{ ID: '1', Display_lang: 'Runecloth', OverallQualityID: '2', SellPrice: '100', Bonding: '0', RequiredLevel: '50', Stackable: '20' }],
    looks: [{ ID: '10', DefaultIconFileDataID: '77' }, { ID: '11', DefaultIconFileDataID: '78' }],
    itemLooks: [{ ItemID: '2', ItemAppearanceModifierID: '1', ItemAppearanceID: '11' }, { ItemID: '2', ItemAppearanceModifierID: '0', ItemAppearanceID: '10' }],
  },
  classicItems: new Map([[2, classic], [3, classic]]),
  questieItems: new Map([[2, { mobIds: [], objectIds: [], vendorIds: [], requiredLevel: 12 }]]),
  newItems: new Map([[4, { names: { en: 'New Axe' }, quality: -1, vendorPrice: 7, bindsOnPickup: false, requiredLevel: 60, classId: 2, subclassId: 0 }]]),
  neverMade: new Set([5]),
});

describe('createItemBook', () => {
  it('finds the facts in the client, the 1.12 game, and the API', () => {
    expect(book.findFacts(1)).toEqual({ name: 'Runecloth', quality: 'uncommon', vendorPrice: 100, bindsOnPickup: false, requiredLevel: 50 });
    expect(book.findFacts(2)).toEqual({ name: 'Old Sword', quality: 'rare', vendorPrice: 5, bindsOnPickup: true, requiredLevel: 12 });
    expect(book.findFacts(4)).toEqual({ name: 'New Axe', quality: 'poor', vendorPrice: 7, bindsOnPickup: false, requiredLevel: 60 });
    expect(book.findFacts(5)).toBeNull();
  });

  it('knows which items are in the game', () => {
    expect([1, 2, 3, 4, 5].map(book.isInGame)).toEqual([true, true, false, false, false]);
    expect(book.listIds()).toEqual([1, 2, 4]);
  });

  it('finds the kind, the picture, and the stack', () => {
    expect([1, 3, 4, 9].map((itemId) => book.findClass(itemId).classId)).toEqual([7, 2, 2, null]);
    expect([1, 2, 3].map(book.findIcon)).toEqual(['99', '77', null]);
    expect([1, 2, 9].map(book.findStackSize)).toEqual([20, 1, 1]);
  });
});

describe('findCategory', () => {
  const createFacts = (classId: number, subclassId = 0, changes: Partial<CategoryFacts> = {}): CategoryFacts => ({ classId, subclassId, name: 'Thing', quality: 'common', isCrafted: false, ...changes });

  it.each([
    ['potion', createFacts(0, 1)],
    ['crafted', createFacts(0, 8, { isCrafted: true })],
    ['other', createFacts(0, 8)],
    ['engineering', createFacts(7, 1, { isCrafted: true })],
    ['crafted', createFacts(7, 5, { isCrafted: true })],
    ['cloth', createFacts(7, 5)],
    ['leather', createFacts(7, 0, { name: 'Devilsaur Hide' })],
    ['enchanting', createFacts(7, 0, { name: 'Illusion Dust' })],
    ['drops', createFacts(7, 0)],
    ['quest', createFacts(12)],
    ['weapon', createFacts(2, 0, { quality: 'poor' })],
    ['junk', createFacts(4, 0, { quality: 'poor' })],
    ['armor', createFacts(4)],
    ['recipe', createFacts(9)],
    ['container', createFacts(1)],
    ['drops', createFacts(15)],
    ['junk', createFacts(15, 0, { quality: 'poor' })],
    ['other', createFacts(6)],
  ])('is %s', (category, facts) => {
    expect(findCategory(facts)).toBe(category);
    expect(CATEGORIES.some(({ key }) => key === category)).toBe(true);
  });
});
