import { describe, expect, it } from 'vitest';
import { createDungeon, createDungeonFarm, createItem, createListing } from '../../../tst/samples.ts';
import { createNames } from '../text/names.ts';
import { calculateHourlyShare, listPool } from './loot.ts';
import { searchDungeons } from './search.ts';
import { describeDungeon, formatDungeonLevels, formatUnits } from './texts.ts';

describe('texts', () => {
  it('names the levels and the amounts', () => {
    expect([{ low: 23, high: 26 }, { low: 45, high: 45 }, { low: 0, high: 0 }].map(formatDungeonLevels)).toEqual(['level 23–26', 'level 45', null]);
    expect([1234, 10, 3.14159, 0.25, 0.001].map(formatUnits)).toEqual(['1,234', '10', '3.1', '0.25', '<0.01']);
    expect(describeDungeon(createDungeonFarm())).toBe('5-player dungeon · level 23–26 · 61 kills');
    expect(describeDungeon(createDungeonFarm({ dungeon: createDungeon({ levels: { low: 0, high: 0 } }) }))).toBe('5-player dungeon · 61 kills');
  });
});

describe('loot', () => {
  const book = {
    items: new Map([[1, createItem({ vendorPrice: 10 })], [2, createItem({ vendorPrice: 1000 })]]),
    listings: new Map([[1, createListing({ itemId: 1, price: null })], [2, createListing({ itemId: 2, price: null })]]),
  };

  it('sorts a pool by worth or by amount', () => {
    const drops = new Map([[1, 20], [2, 1]]);

    expect(listPool(book, drops, 'value').map(({ itemId }) => itemId)).toEqual([2, 1]);
    expect(listPool(book, drops, 'chance').map(({ itemId }) => itemId)).toEqual([1, 2]);
  });

  it('shares an hour among the group', () => expect(calculateHourlyShare(createDungeonFarm({ runsPerHour: 2, groupSize: 5 }), 1000)).toBe(400));
});

it('finds dungeons by their own name and by their best drops', () => {
  const names = createNames('en', new Map([[1, createItem({ name: 'Wool Cloth' })]]), null);
  const farms = [createDungeonFarm({ topItems: [1] }), createDungeonFarm({ name: "Zul'Farrak" })];
  const search = (text: string): readonly string[] => searchDungeons(farms, text, names).map(({ name }) => name);

  expect(search('zul')).toEqual(["Zul'Farrak"]);
  expect(search('wool')).toEqual(['The Stockade']);
  expect(search('')).toHaveLength(2);
});
