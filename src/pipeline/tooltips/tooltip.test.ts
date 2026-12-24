import { describe, expect, it } from 'vitest';
import type { TooltipLine } from '../../schema/catalog.ts';
import type { Row } from '../table.ts';
import { createSampleGame, sampleGame } from './samples.ts';
import { type ItemRecord, createTooltip } from './tooltip.ts';

const ARMOR = { classId: 4, subclassId: 1, flavor: '' };
const base = { ID: '1', ItemLevel: '60', OverallQualityID: '3' };

const describeItem = (item: ItemRecord, game = sampleGame): readonly string[] =>
  createTooltip(game, item).map(({ text, end }) => (end ? `${text} | ${end}` : text));

/** The columns for an item's stats, each with its share of what the item can have. */
const createStats = (stats: readonly (readonly [statId: string, share: string])[]): Row =>
  Object.fromEntries(stats.flatMap(([statId, share], place) => [[`StatModifier_bonusStat_${place}`, statId], [`StatPercentEditor_${place}`, share]]));

const findLine = (lines: readonly TooltipLine[], text: string): TooltipLine | undefined => lines.find((line) => line.text.includes(text));

describe('createTooltip for equipment', () => {
  it('describes armor with its stats in the order of the game', () => {
    const stats = createStats([['38', '5000'], ['51', '1250'], ['7', '-1250'], ['4', '2500'], ['-1', '2500']]);
    const row = { ...base, ...stats, Bonding: '2', InventoryType: '20' };
    const lines = createTooltip(sampleGame, { ...ARMOR, row });
    expect(lines.map(({ text }) => text)).toEqual(['Binds when equipped', 'Chest', '18 Armor', '+20 Strength', '-10 Stamina', '+10 Fire Resistance', '+40 Attack Power']);
    expect(findLine(lines, 'Strength')?.color).toBe('plain');
    expect(findLine(lines, 'Attack')?.color).toBe('effect');
  });

  it('puts the kind of an item at the end of its line, but not for a cloak', () => {
    expect(describeItem({ ...ARMOR, row: { ...base, InventoryType: '5' } })).toEqual(['Chest | Cloth', '18 Armor']);
    expect(describeItem({ ...ARMOR, row: { ...base, InventoryType: '16' } })).toEqual(['Back', '9 Armor']);
  });

  it('describes a weapon and a shield', () => {
    const weapon = { ...base, InventoryType: '17', ItemDelay: '3000', DmgVariance: '0.5' };
    expect(describeItem({ classId: 2, subclassId: 8, flavor: '', row: weapon })).toEqual(['Two-Hand | Sword', '90 - 150 Damage | Speed 3.00', '(40 damage per second)']);
    expect(describeItem({ classId: 4, subclassId: 6, flavor: '', row: { ...base, InventoryType: '14' } })).toEqual(['Off Hand', '2,000 Armor', '5,000 Block']);
  });

  it.each([['ko', 'Strength +20'], ['tw', '+20Strength'], ['de', '+20 Strength']])('writes stats as the language %s does', (language, line) => {
    const row = { ...base, InventoryType: '5', ...createStats([['4', '2500']]) };
    expect(describeItem({ ...ARMOR, row }, createSampleGame(language))).toContain(line);
  });
});

describe('createTooltip for other items', () => {
  it('describes ammunition and bags', () => {
    expect(describeItem({ classId: 6, subclassId: 2, flavor: '', row: base })).toEqual(['Adds 17.5 damage per second']);
    expect(describeItem({ classId: 1, subclassId: 0, flavor: '', row: { ...base, ContainerSlots: '14', InventoryType: '18' } })).toEqual(['14 Slot Bag']);
  });

  it.each([
    [{ MaxCount: '1' }, 'Unique'],
    [{ MaxCount: '5' }, 'Unique (5)'],
    [{ Flags_0: '524288' }, 'Unique-Equipped'],
    [{ LimitCategory: '3', MaxCount: '1' }, 'Unique: Gems (2)'],
    [{ StartQuestID: '12' }, 'This Item Begins a Quest'],
    [{ Bonding: '1', Flags_0: '134217728' }, 'Binds to account'],
  ])('describes the limits of %o', (columns, line) => {
    expect(describeItem({ classId: 15, subclassId: 0, flavor: '', row: { ...base, ...columns } })).toEqual([line]);
  });

  it('lists what a player needs', () => {
    const row = { ...base, AllowableClass: '129', RequiredLevel: '40', RequiredSkill: '197', RequiredSkillRank: '250', RequiredAbility: '101', MinFactionID: '576', MinReputation: '5' };
    expect(describeItem({ classId: 15, subclassId: 0, flavor: '', row })).toEqual([
      'Classes: Warrior, Mage',
      'Requires Level 40',
      'Requires Tailoring (250)',
      'Requires Healing Potion',
      'Requires Timbermaw Hold - Honored',
    ]);
  });

  it('lists effects by their place, the set, and the flavor text', () => {
    const row = { ...base, ID: '500', ItemSet: '9' };
    const lines = createTooltip(sampleGame, { classId: 15, subclassId: 0, flavor: 'Smells of tests.', row });
    expect(lines).toEqual([
      { color: 'effect', text: 'Use: Restores 140 to 180 health. (2 Min Cooldown)', end: null },
      { color: 'effect', text: 'Equip: Hits up to 3 targets within 10 yards for 40.', end: null },
      { color: 'gold', text: 'Vestments of Tests (0/2)', end: null },
      { color: 'gray', text: '(2) Set: Restores 140 to 180 health.', end: null },
      { color: 'gray', text: '(4) Set: Hits up to 3 targets within 10 yards for 40.', end: null },
      { color: 'gold', text: '"Smells of tests."', end: null },
    ]);
  });

  it('says what a recipe teaches', () => {
    expect(describeItem({ classId: 9, subclassId: 0, flavor: 'Teaches you to test.', row: { ...base, ID: '501' } })).toEqual(['Use: Teaches you to test.']);
  });
});
