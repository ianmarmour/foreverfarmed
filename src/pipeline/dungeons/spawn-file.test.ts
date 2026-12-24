import { describe, expect, it } from 'vitest';
import { dungeonSpawnsSchema } from './spawn-file.ts';

describe('dungeonSpawnsSchema', () => {
  const stored = {
    missed: 7.8,
    runs: { 'Dire Maul East': { map: 429, place: 'Dire Maul', calm: [2], mobs: [[1, 1, 2, 3, 0.5], [2, 1, 2, 3, 1, 5], [3, 1, 2, 3, 1, [4, 5, 6]]], things: [[9, 1, 2, 3, 1]] } },
  };

  it('writes what it reads', () => {
    expect(dungeonSpawnsSchema.encode(dungeonSpawnsSchema.parse(stored))).toEqual(stored);
  });

  it('names what a mob does when nobody is near', () => {
    expect(dungeonSpawnsSchema.parse(stored).runs['Dire Maul East']?.mobs.map(({ roams }) => roams)).toEqual([null, 5, [4, 5, 6]]);
  });
});
