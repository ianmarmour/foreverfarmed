import { describe, expect, it } from 'vitest';
import { createGatherLoop } from '../../../tst/samples.ts';
import type { LoopIndex } from '../../schema/loop.ts';
import { createNames } from '../text/names.ts';
import { findAmounts, searchLoops } from './loops.ts';

describe('searchLoops', () => {
  const names = { ...createNames('en', new Map(), null), findItemName: (itemId: number) => (itemId === 1 ? 'Grom’s Blood' : 'Sungrass') };
  const loops = [createGatherLoop(), createGatherLoop({ name: 'Felwood', items: [{ itemId: 1, unitsPerHour: 2, copperPerHour: 9 }] })];

  it.each([
    ['', ['Blasted Lands', 'Felwood']],
    ['blasted', ['Blasted Lands']],
    ['BLOOD', ['Felwood']],
    ['peacebloom', []],
  ])('finds the zones for "%s"', (text, zones) => expect(searchLoops(loops, text, names).map(({ name }) => name)).toEqual(zones));
});

it('finds how likely the amounts of an item are', () => {
  const amounts = { least: 2, chances: [11.1, 22.2, 33.3, 22.2, 11.1] };
  const types: LoopIndex['types'] = new Map([[9, { yields: [{ itemId: 1, chance: 100, units: 4, amounts }, { itemId: 2, chance: 5, units: 0.1, amounts: null }], respawnSeconds: 300, gathers: 1 }]]);
  const index: LoopIndex = { built: 0, sight: 100, layerSwaps: [0], speeds: [7], falls: ['None'], skills: [1], damagePerSecond: 350, types, zones: new Map() };

  expect([...findAmounts(createGatherLoop(), index)]).toEqual([[1, amounts]]);
});
