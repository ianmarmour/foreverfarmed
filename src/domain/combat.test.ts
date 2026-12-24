import { describe, expect, it } from 'vitest';
import { calculatePullDamage, calculateTravelSeconds } from './combat.ts';

describe('calculateTravelSeconds', () => {
  it('walks to a close spawn point even with a mount', () => {
    expect(calculateTravelSeconds(14, 14)).toBe(2);
  });

  it('mounts up for a far one', () => {
    expect(calculateTravelSeconds(140, 14)).toBe(3 + 10);
  });

  it('enters a travel form faster than it mounts', () => {
    expect(calculateTravelSeconds(98, 9.8)).toBeCloseTo(1.5 + 10);
  });

  it('takes no time when the next one is right here', () => {
    expect(calculateTravelSeconds(0, 14)).toBe(0);
  });
});

describe('calculatePullDamage', () => {
  const weak = { health: 1000, damagePerSecond: 10 };
  const deadly = { health: 1000, damagePerSecond: 100 };

  it('is what one mob does until it is dead', () => {
    expect(calculatePullDamage([deadly], 100)).toBe(1000);
  });

  it('kills the most dangerous mob first, in whatever order they stand', () => {
    expect(calculatePullDamage([weak, deadly], 100)).toBe(100 * 10 + 10 * 20);
    expect(calculatePullDamage([deadly, weak], 100)).toBe(100 * 10 + 10 * 20);
  });
});
