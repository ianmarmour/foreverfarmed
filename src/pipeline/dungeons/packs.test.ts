import { describe, expect, it } from 'vitest';
import { groupPlaces, measurePacks } from './packs.ts';

const createPlace = (x: number, height = 0) => ({ x, y: 0, z: height });

describe('groupPlaces', () => {
  it('chains places that are within reach of each other', () => {
    const places = [0, 100, 10, 20, 110].map((x) => createPlace(x));
    expect(groupPlaces(places, 15)).toEqual([[0, 2, 3], [1, 4]]);
  });

  it('counts a yard of height twice', () => {
    expect(groupPlaces([createPlace(0), createPlace(0, 8)], 15)).toHaveLength(2);
    expect(groupPlaces([createPlace(0), createPlace(0, 7)], 15)).toHaveLength(1);
  });
});

describe('measurePacks', () => {
  it('walks from the first pack to the closest one left', () => {
    expect(measurePacks([0, 10, 300, 105].map((x) => createPlace(x)))).toEqual({ packCount: 3, walkYards: 295 });
  });

  it('gives null for a single place', () => {
    expect(measurePacks([createPlace(0)])).toBeNull();
  });
});
