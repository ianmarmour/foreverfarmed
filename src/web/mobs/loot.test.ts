import { describe, expect, it } from 'vitest';
import type { PriceBook } from '../../domain/price.ts';
import { createDrop, createItem } from '../../../tst/samples.ts';
import { listLoot } from './loot.ts';

const BOOK: PriceBook = {
  items: new Map([[1, createItem({ vendorPrice: 100 })], [2, createItem({ vendorPrice: 5000 })], [3, createItem({ vendorPrice: 100 })], [4, createItem({ vendorPrice: 9000 })]]),
  listings: new Map(),
};
const COMMON = createDrop({ itemId: 1, chance: 50, units: 0.5 });
const SCARCE = createDrop({ itemId: 2, chance: 2, units: 0.02 });
const QUEST = createDrop({ itemId: 4, chance: 80, units: 0.8, isQuestOnly: true });
const DROPS = [COMMON, SCARCE, createDrop({ itemId: 3, chance: 40, units: 0.5 }), QUEST];

const listIds = (...rest: [minimumChance: number, order: 'value' | 'chance']): readonly number[] => listLoot(BOOK, DROPS, ...rest).map(({ drop }) => drop.itemId);

describe('listLoot', () => {
  it('sorts by value, and equal values by chance', () => expect(listIds(0, 'value')).toEqual([2, 1, 3, 4]));
  it('sorts by chance', () => expect(listIds(0, 'chance')).toEqual([4, 1, 3, 2]));
  it('gives the value of 100 kills, and none to quest items', () => {
    expect(listLoot(BOOK, [SCARCE, QUEST], 0, 'value').map(({ earnings }) => earnings.total)).toEqual([10_000, 0]);
  });
  it('marks unlikely drops, but never quest items', () => {
    const quest = createDrop({ itemId: 4, chance: 1, isQuestOnly: true });
    expect(listLoot(BOOK, [COMMON, SCARCE, quest], 5, 'chance').map(({ isLeftOut }) => isLeftOut)).toEqual([false, true, false]);
  });
});
