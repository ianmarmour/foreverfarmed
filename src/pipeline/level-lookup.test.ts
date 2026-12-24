import { describe, expect, it } from 'vitest';
import { createLevelLookup, isEliteRank } from './level-lookup.ts';

describe('createLevelLookup', () => {
  const createSamples = (level: number, values: readonly number[]) => values.map((value) => ({ level, isElite: false, value }));
  const lookUp = createLevelLookup([...createSamples(50, [5, 1, 4, 2, 3]), ...createSamples(52, [100, 200])]);

  it('gives the middle value of a level', () => {
    expect(lookUp(50, false)).toBe(3);
  });

  it('takes a lower level when there are too few mobs', () => {
    expect(lookUp(52, false)).toBe(3);
  });

  it('gives null when no level has enough', () => {
    expect(lookUp(49, false)).toBeNull();
    expect(lookUp(60, true)).toBeNull();
  });
});

describe('isEliteRank', () => {
  it('counts elites, rare elites, and bosses', () => {
    expect([0, 1, 2, 3, 4].map(isEliteRank)).toEqual([false, true, true, true, false]);
  });
});
