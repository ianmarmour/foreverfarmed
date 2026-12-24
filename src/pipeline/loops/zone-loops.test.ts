import { describe, expect, it } from 'vitest';
import { HERB, LOTUS, VEIN, createFacts, createRing } from './samples.ts';
import { FALLS, LAYER_SWAPS, SKILLS, SPEEDS, findZoneLoops } from './zone-loops.ts';

const facts = createFacts([...createRing(8, 12), [50, 50, LOTUS], [52, 50, LOTUS]]);

describe('findZoneLoops', () => {
  it('has a loop for every combination of settings', () => {
    const { combos, loops, paths } = findZoneLoops(facts, 'herbalism');
    expect(combos).toHaveLength(LAYER_SWAPS.length * SPEEDS.length * FALLS.length * SKILLS.herbalism.length);
    expect(new Set(combos)).toEqual(new Set(loops.keys()));
    expect(paths).toHaveLength(loops.length);
  });

  it('shares a loop while more skill opens nothing new', () => {
    const { combos, loops } = findZoneLoops(facts, 'herbalism');
    const [first, , , , fifth, last] = combos;
    expect([fifth, loops[last ?? -1]?.skill]).toEqual([first, 300]);
    expect(loops[first ?? -1]?.pools.map(({ nodeId }) => nodeId)).toEqual([HERB]);
  });

  it('knows when there is nothing for a profession', () => {
    const { combos, loops } = findZoneLoops(facts, 'mining');
    expect([new Set(combos), loops]).toEqual([new Set([-1]), []]);
    expect(findZoneLoops(createFacts([[50, 50, VEIN], [60, 50, VEIN]]), 'mining').loops.length).toBeGreaterThan(0);
  });
});
