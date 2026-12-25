import { describe, expect, it } from 'vitest';
import { createDungeon, createDungeonFarm, createItem, createListing } from '../../../tst/samples.ts';
import type { DungeonSettings } from '../../domain/dungeon.ts';
import { createNames } from '../text/names.ts';
import { calculateHourlyShare, listPool } from './loot.ts';
import { searchDungeons } from './search.ts';
import { describeBoard, describeDungeon, describeRun, formatDungeonLevels, formatUnits } from './texts.ts';

const settings: DungeonSettings = {
  groupDamagePerSecond: 1200,
  isBossRun: true,
  opensChests: true,
  gathersHerbs: false,
  gathersOre: false,
  countsReals: false,
  includesSkinning: false,
  minimumChance: 0,
};

describe('texts', () => {
  it('names the levels and the amounts', () => {
    expect([{ low: 23, high: 26 }, { low: 45, high: 45 }, { low: 0, high: 0 }].map(formatDungeonLevels)).toEqual(['level 23–26', 'level 45', null]);
    expect([1234, 10, 3.14159, 0.25, 0.001].map(formatUnits)).toEqual(['1,234', '10', '3.1', '0.25', '<0.01']);
    expect(describeDungeon(createDungeonFarm())).toBe('5-player dungeon · level 23–26 · 61 kills');
    expect(describeDungeon(createDungeonFarm({ dungeon: createDungeon({ levels: { low: 0, high: 0 } }) }))).toBe('5-player dungeon · 61 kills');
  });

  it('says what the board counts', () => {
    expect(describeBoard(true, false)).toMatch(/^A boss run by a group of five: .* Up to 5 instances an hour\.$/);
    expect(describeBoard(false, true)).toMatch(/^A full clear by a group of five: .* Undermine Reals included: the first run of the day\.$/);
  });

  it('says where a run takes its time', () => {
    const farm = createDungeonFarm({ dungeon: createDungeon({ packCount: 20 }), pace: { factor: 1.4, recordedRuns: 1 } });

    expect(describeRun(farm, settings)).toContain(
      'A boss run by 5 players at 1,200 group DPS, at the pace of 1 recorded run, waits and all: 7 min fighting, 5 min walking, 3 min looting and rolling, 2 min drinking.',
    );
    expect(describeRun(farm, { ...settings, isBossRun: false })).toContain('5 min walking between packs (20 of them)');
  });

  it('adjusts to a larger group and to many recorded runs', () => {
    const text = describeRun(createDungeonFarm({ groupSize: 10, pace: { factor: 1, recordedRuns: 40 }, time: { fighting: 60, walking: 60, looting: 60, drinking: 60, opening: 60 } }), settings);

    expect(text).toContain('by 10 players at 2,400 group DPS, at the pace of 40 recorded runs (their quicker quarter)');
    expect(text).toContain('and 60 s opening chests and picking up loot.');
    expect(text).toContain('so you get a 10th of all of it');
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
