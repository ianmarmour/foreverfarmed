import { describe, expect, it } from 'vitest';
import type { GatherSettings } from '../../domain/loop.ts';
import { describeFinds, describeSkill, formatAmount, formatExactLap, formatLap } from './texts.ts';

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
