import { describe, expect, it } from 'vitest';
import { createGatherLoop, createLoopHour } from '../../../tst/samples.ts';
import type { GatherSettings } from '../../domain/loop.ts';
import { describeAmounts, describeFinds, describeLoop, describeSkill, formatAmount, formatExactLap, formatLap } from './texts.ts';

const AMOUNTS = { least: 2, chances: [11.1, 22.2, 33.3, 22.2, 11.1] };
const settings: GatherSettings = { profession: 'herbalism', skill: 300, speed: 11.2, fall: 1, gloves: 'skill5', bountifulHarvest: 0, damagePerSecond: 350, layerSwaps: 10 };

describe('the figures', () => {
  it.each([[0.72, '0.7'], [9.96, '10'], [33.6, '34'], [1234, '1,234']])('writes %d as %s', (amount, text) => expect(formatAmount(amount)).toBe(text));
  it.each([[45, '45 s', '0.8 min'], [75, '1 min', '1.3 min'], [358, '6 min', '6.0 min'], [700, '12 min', '12 min']])(
    'writes a lap of %d seconds as %s and %s',
    (seconds, short, exact) => expect([formatLap(seconds), formatExactLap(seconds)]).toEqual([short, exact]),
  );
  it('has the skill with gloves', () => expect(describeSkill(settings)).toBe('Herbalism 305'));
});

describe('describeFinds', () => {
  it('has the range of a roll', () => expect(describeFinds('herbalism', 33.6, 134, AMOUNTS)).toBe('34 plants, 2–6 each'));
  it('has the average without one', () => expect(describeFinds('mining', 4.94, 14.8, null)).toBe('4.9 veins × 3'));
  it('says nothing about rare finds', () => expect(describeFinds('mining', 0.4, 1, null)).toBeNull());
});

it('says how likely each amount is', () => {
  expect(describeAmounts(AMOUNTS)).toBe('A plant gives 2 to 6 herbs: 2 (11%), 3 (22%), 4 (33%), 5 (22%), 6 (11%).');
});

describe('describeLoop', () => {
  const describe = (changes: Partial<GatherSettings>, hour = createLoopHour()) => describeLoop(createGatherLoop({ hour }), { ...settings, ...changes }, 100);

  it('leaves out the fights of a loop without any', () => {
    expect(describe({})).not.toContain('fight');
    expect(describe({}, createLoopHour({ mobHealthPerLap: 7000 }))).toContain('About 20 s of each lap is fighting mobs');
  });
  it('counts the time to remount', () => {
    expect(describe({})).toContain('(5 s a plant, 3 of them to remount)');
    expect(describe({ profession: 'mining' })).toContain('(2 s a swing, several swings a vein, 3 s to remount)');
    expect(describe({ speed: 7 })).toContain('(2 s a plant).');
  });
  it('says whether layer swaps pay', () => {
    expect(describe({}, createLoopHour({ layerSwaps: 1 }))).toContain('each of 1 layer swap an hour finds them all back');
    expect(describe({})).toContain("layer swaps don't pay on a loop this long");
    expect(describe({ layerSwaps: 0 })).not.toContain('layer swap');
  });
  it('knows about caves only for ore', () => {
    expect(describe({ profession: 'mining' })).toContain('caves');
    expect(describe({})).not.toContain('caves');
  });
});
