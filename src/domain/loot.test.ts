import { describe, expect, it } from 'vitest';
import { createDrop, createItem, createListing, createMob } from '../../tst/samples.ts';
import { totalValue, valueMob } from './loot.ts';

const book = {
  items: new Map([[1, createItem()], [2, createItem({ vendorPrice: 10 })]]),
  listings: new Map([[1, createListing()]]),
};

describe('valueMob', () => {
  it('adds coin to the drops of 100 kills', () => {
    const { loot, skinning } = valueMob(book, createMob(), { drops: [createDrop(), createDrop({ itemId: 2, units: 1 })], skins: [] }, 0);

    expect(loot).toEqual({ total: 50 * 100 + 50 * 950 + 100 * 10, fromAuctions: 50 * 950, topDrops: [{ itemId: 1, chance: 50 }] });
    expect(skinning).toBeNull();
  });

  it.each([
    ['quest items', createDrop({ isQuestOnly: true }), 0],
    ['drops under the minimum chance', createDrop({ chance: 0.5 }), 1],
  ])('leaves out %s', (_, drop, minimumChance) => {
    const { loot } = valueMob(book, createMob({ coin: 0 }), { drops: [drop], skins: [] }, minimumChance);

    expect(loot.total).toBe(0);
  });

  it("shares one day's sales between an item that is both a drop and a skin", () => {
    const { skinning } = valueMob(book, createMob(), { drops: [createDrop({ units: 0.8 })], skins: [createDrop({ units: 0.8 })] }, 0);

    expect(skinning).toMatchObject({ total: 20 * 950 + 60 * 100, fromAuctions: 20 * 950 });
  });
});

describe('totalValue', () => {
  const value = valueMob(book, createMob(), { drops: [], skins: [createDrop()] }, 0);

  it('counts skins only when the player skins', () => {
    expect(totalValue(value, false)).toEqual({ total: 5000, fromAuctions: 0, topDrops: [] });
    expect(totalValue(value, true)).toEqual({ total: 5000 + 47_500, fromAuctions: 47_500, topDrops: [{ itemId: 1, chance: 50 }] });
  });
});
