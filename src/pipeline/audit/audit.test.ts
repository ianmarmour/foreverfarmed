import { describe, expect, it } from 'vitest';
import { createDrop, createItem, createLootPool, createMob } from '../../../tst/samples.ts';
import type { Drop } from '../../schema/mob.ts';
import type { DropTables } from '../sources/drop-tables.ts';
import { createTestDump } from '../testing/dump.ts';
import { createClassicDrop, createCreature, createKills, createRecordedMob } from '../testing/sources.ts';
import { checkClassic } from './classic-checks.ts';
import { type PublishedLoot, type RateReport, checkRates } from './rate-checks.ts';
import { describeClassic, describeRates, describeRecipes } from './report.ts';

const MOB = 7441;
const CLOTH = 1;
const RECIPE = 2;
const QUEST_ITEM = 3;

const createLoot = (drops: readonly Partial<Drop>[]): PublishedLoot => ({
  items: new Map([[CLOTH, createItem()], [RECIPE, createItem({ name: 'Plans: Axe', category: 'recipe' })], [QUEST_ITEM, createItem({ name: 'Totem' })]]),
  mobs: [createMob({ id: MOB })],
  pools: new Map([[MOB, createLootPool({ drops: drops.map(createDrop) })]]),
});

/** What players saw of the mob: how many corpses gave each item. */
const createTables = (corpses: number, drops: Readonly<Record<number, number>>, kills = corpses): DropTables => ({
  builtAt: 0,
  submissions: 1,
  mobs: new Map([[MOB, createRecordedMob({ groups: [createKills(corpses, Object.fromEntries(Object.entries(drops).map(([itemId, count]) => [itemId, [count, count]])), { kills })] })]]),
  questItemIds: new Set([QUEST_ITEM]),
});

const countFindings = ({ checkedCount, tooHigh, tooLow, missing }: RateReport): readonly number[] => [checkedCount, tooHigh.length, tooLow.length, missing.length];

describe('checkRates', () => {
  it('accepts a rate that players saw', () => {
    expect(countFindings(checkRates(createLoot([{ chance: 40 }]), createTables(100, { [CLOTH]: 40 })))).toEqual([1, 0, 0, 0]);
  });

  it('finds rates that are far too high or too low', () => {
    expect(countFindings(checkRates(createLoot([{ chance: 80 }]), createTables(100, { [CLOTH]: 30 })))).toEqual([1, 1, 0, 0]);
    expect(countFindings(checkRates(createLoot([{ chance: 2 }]), createTables(100, { [CLOTH]: 30 })))).toEqual([1, 0, 1, 0]);
  });

  it('compares with the corpses, and not with the kills that left none', () => {
    expect(countFindings(checkRates(createLoot([{ chance: 40 }]), createTables(100, { [CLOTH]: 80 }, 200)))).toEqual([1, 0, 0, 0]);
  });

  it('finds an item that the table leaves out, unless a quest needs it', () => {
    const { missing } = checkRates(createLoot([]), createTables(100, { [CLOTH]: 3, [QUEST_ITEM]: 50, [RECIPE]: 2 }));
    expect(missing).toMatchObject([{ mob: 'Winterfall Totemic (7441)', item: 'Runecloth (1)', drops: 3, corpses: 100 }]);
  });

  it('says nothing about a mob with few corpses, or a rate that nobody knows', () => {
    expect(countFindings(checkRates(createLoot([{ chance: 80 }]), createTables(29, {})))).toEqual([0, 0, 0, 0]);
    expect(countFindings(checkRates(createLoot([{ isRateUnknown: true }, { isQuestOnly: true }, { itemId: QUEST_ITEM }]), createTables(100, {})))).toEqual([0, 0, 0, 0]);
  });
});

describe('checkClassic', () => {
  const creatures = new Map([[MOB, createCreature({ loot: new Map([[CLOTH, createClassicDrop(0.4)], [RECIPE, createClassicDrop(0.2)]]) })]]);
  const createLine = (item: number, percent: number, reference = 0) => ({ entry: MOB, item, ChanceOrQuestChance: percent, mincountOrRef: -reference });

  it('finds a rate that is not the one of its lines', () => {
    const dump = createTestDump({ creatureLoot: [createLine(CLOTH, 25), createLine(CLOTH, 15), createLine(RECIPE, 10)] });
    expect(checkClassic(dump, { creatures })).toEqual({ comparedCount: 2, mismatches: [{ creatureId: MOB, itemId: RECIPE, percent: 10, chance: 0.2 }] });
  });

  it('leaves out an item that another table gives as well', () => {
    const dump = createTestDump({ creatureLoot: [createLine(RECIPE, 10), createLine(0, 100, 5)], sharedLoot: [{ ...createLine(0, 100, 6), entry: 5 }, { ...createLine(RECIPE, 10), entry: 6 }] });
    expect(checkClassic(dump, { creatures }).comparedCount).toBe(0);
  });
});

describe('the report', () => {
  it('lists the rates, with the worst first and no more than 15', () => {
    const loot = createLoot(Array.from({ length: 17 }, (_, index) => ({ chance: 60 + index })));
    const lines = describeRates(checkRates(loot, createTables(100, { [CLOTH]: 10 })));
    expect(lines[0]).toBe('1. Forever: 17 rates on mobs with 30+ looted corpses');
    expect(lines[2]).toBe('  Winterfall Totemic (7441)          Runecloth (1)                                ours     76%  seen     10% (10/100)');
    expect(lines).toContain('  … and 2 more');
  });

  it('lists the likely recipes that nobody measured', () => {
    const recipe = { itemId: RECIPE, chance: 2 };
    expect(describeRecipes(createLoot([{ ...recipe, isMeasured: false }, recipe, { chance: 2, isMeasured: false }]))).toEqual([
      '2. 1 recipes or patterns at 1%+ without a Forever measurement:',
      '  Winterfall Totemic (7441)          Plans: Axe (2)                               2%',
    ]);
  });

  it('lists the lines that the 1.12 file got wrong', () => {
    const lines = describeClassic({ comparedCount: 5, mismatches: [{ creatureId: MOB, itemId: 99, percent: 10, chance: 0.2 }] }, new Map());
    expect(lines).toEqual(['3. 1.12 extract: 5 plain rows compared, 1 off:', '  creature 7441 item (99)                                    row 10%  extract 20%']);
  });
});
