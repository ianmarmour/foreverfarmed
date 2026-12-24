import { describe, expect, it } from 'vitest';
import { SQUARE_YARDS } from '../client/terrain.ts';
import { createAttacker, createTestZone } from '../testing/zone.ts';
import { findSiteFight, measureMobCost } from './mob-cost.ts';

const grid = createTestZone({ rowCount: 20, columnCount: 20 });
/** Stands in the middle of the square in the tenth row and column. */
const attacker = createAttacker(52.5, 52.5);

/** Adds up what one row of squares costs. */
const sumRow = (values: Float32Array, row: number): number => values.subarray(row * 20, (row + 1) * 20).reduce((total, value) => total + value * SQUARE_YARDS, 0);

describe('measureMobCost', () => {
  it('spreads a fight over the way through the middle', () => {
    const { seconds, health } = measureMobCost(grid, [attacker]);
    expect(sumRow(seconds, 10) / (3500 / 350 + 3)).toBeCloseTo(1, 0);
    expect(sumRow(health, 10) / 3500).toBeCloseTo(1, 0);
    expect([sumRow(seconds, 6) < sumRow(seconds, 10), sumRow(seconds, 2)]).toEqual([true, 0]);
  });

  it('adds up mobs, and notices those of a low level later', () => {
    const [one, two, low] = [[attacker], [attacker, attacker], [createAttacker(52.5, 52.5, { level: 48 })]].map((attackers) => measureMobCost(grid, attackers).seconds);
    expect(two?.[210]).toBeCloseTo(2 * (one?.[210] ?? 0));
    expect([one?.[206], low?.[206], low?.[209]].map((cost) => (cost ?? 0) > 0)).toEqual([true, false, true]);
  });

  it('walls off a mob that would kill the gatherer', () => {
    const { seconds, health } = measureMobCost(grid, [createAttacker(52.5, 52.5, { damagePerSecond: 600 })]);
    expect([seconds[210], health[210]]).toEqual([120, 0]);
  });
});

describe('findSiteFight', () => {
  it('counts every mob that notices the gatherer', () => {
    expect(findSiteFight(grid, [attacker, attacker, createAttacker(0, 0)], 212)).toEqual({ health: 7000, isOverwhelming: false });
    expect(findSiteFight(grid, [attacker, attacker, attacker, attacker], 212)).toEqual({ health: 14_000, isOverwhelming: true });
    expect(findSiteFight(grid, [attacker], 0)).toBeNull();
  });
});
