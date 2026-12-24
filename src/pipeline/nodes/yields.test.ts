import { describe, expect, it } from 'vitest';
import { createRecord } from '../testing/sources.ts';
import type { NodeYield } from '../../schema/gathering.ts';
import { createType } from './samples.ts';
import { countRolls, listYields, rollAmounts } from './yields.ts';

const DREAMFOIL = 13463;
const SEED = 100;
const BLACK_LOTUS = 13468;
const NODE = 176584;

const createYield = (itemId: number, chance: number, units: number): NodeYield => ({ itemId, chance, units, amounts: null });

describe('rollAmounts', () => {
  it('gives an even chance for one roll', () => {
    expect(rollAmounts({ least: 1, most: 3 }, 1)).toEqual({ least: 1, chances: [33.3, 33.3, 33.3] });
  });

  it('makes the middle most likely for two rolls', () => {
    expect(rollAmounts({ least: 1, most: 3 }, 2)).toEqual({ least: 2, chances: [11.1, 22.2, 33.3, 22.2, 11.1] });
  });
});

describe('countRolls', () => {
  const types = new Map([[NODE, createType({ yields: [createYield(DREAMFOIL, 100, 2)] })]]);
  const createGathers = (gathers: number, units: number) => [{ nodeId: NODE, gathers, units: new Map([[DREAMFOIL, units]]) }];

  it('compares the newest picks with the old amount', () => {
    expect(countRolls([createGathers(100, 590), createGathers(100, 200)], types)).toBe(3);
  });

  it('adds up older versions until there are enough picks', () => {
    expect(countRolls([createGathers(10, 20), createGathers(90, 180)], types)).toBe(1);
  });

  it('takes the usual number when there are too few picks', () => {
    expect(countRolls([createGathers(99, 990)], types)).toBe(2);
  });
});

describe('listYields', () => {
  it('rolls the herb of a plant, but not its extras', () => {
    const objects = new Map([[NODE, createRecord('Peacebloom', 100, { [DREAMFOIL]: [90, 2, 3], [SEED]: [10, 1, 1] })]]);
    expect(listYields(createType({ name: 'Peacebloom' }), NODE, objects, 2)).toEqual([
      { itemId: DREAMFOIL, chance: 90, units: 3.6, amounts: { least: 2, chances: [11.1, 22.2, 33.3, 22.2, 11.1] } },
      { itemId: SEED, chance: 10, units: 0.1, amounts: null },
    ]);
  });

  it('adds the bonus Black Lotus to the plants that have it', () => {
    const objects = new Map([[NODE, createRecord('Dreamfoil', 100, { [DREAMFOIL]: [100, 2, 3], [BLACK_LOTUS]: [2, 1, 1] })]]);
    expect(listYields(createType(), NODE, objects, 2).at(-1)).toEqual({ itemId: BLACK_LOTUS, chance: 2, units: 0.02, amounts: null });
  });

  it('keeps the extras of the 1.12 game when players recorded another plant with the name', () => {
    const type = createType({ name: 'Peacebloom', yields: [createYield(DREAMFOIL, 100, 2), createYield(SEED, 20, 0.2)] });
    const other = createRecord('Peacebloom', 10, { [DREAMFOIL]: [10, 2, 3] });
    expect(listYields(type, NODE, new Map([[1, other]]), 2).map(({ itemId }) => itemId)).toEqual([DREAMFOIL, SEED]);
    expect(listYields(type, NODE, new Map([[NODE, other]]), 2).map(({ itemId }) => itemId)).toEqual([DREAMFOIL]);
  });

  it('gives what the 1.12 game does when nobody recorded the node', () => {
    const yields = [createYield(DREAMFOIL, 100, 2)];
    expect(listYields(createType({ name: 'Peacebloom', yields }), NODE, new Map(), 1)).toEqual([{ ...yields[0], amounts: { least: 1, chances: [33.3, 33.3, 33.3] } }]);
    expect(listYields(createType({ name: 'Tin Vein', profession: 'mining', yields }), NODE, new Map(), 2)).toEqual(yields);
  });

  it('takes a covered vein for the plain one', () => {
    const objects = new Map([[1, createRecord('Small Thorium Vein', 10, { 10620: [5, 2, 3] })]]);
    expect(listYields(createType({ name: 'Ooze Covered Thorium Vein', profession: 'mining' }), NODE, objects, 2)).toEqual([createYield(10620, 50, 1)]);
  });

  it('leaves out items that hardly ever came up', () => {
    const objects = new Map([[NODE, createRecord('Tin Vein', 10_000, { 1: [5000, 1, 1], 2: [9, 1, 1] })]]);
    expect(listYields(createType({ name: 'Tin Vein', profession: 'mining' }), NODE, objects, 2)).toHaveLength(1);
  });
});
