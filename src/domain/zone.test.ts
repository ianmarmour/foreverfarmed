import { describe, expect, it } from 'vitest';
import { type ZoneBox, findWorldPlace, isInside, measureDistance, measureScale } from './zone.ts';

const box: ZoneBox = [-1000, 200, 1000, 3200];

describe('measureScale', () => {
  it('gives the yards of one percent', () => {
    expect(measureScale(box)).toEqual({ across: 30, down: 20 });
  });
});

describe('findWorldPlace', () => {
  it('counts from the top left corner of the map', () => {
    expect(findWorldPlace(box, { x: 0, y: 0 })).toEqual({ north: 1000, west: 3200 });
    expect(findWorldPlace(box, { x: 100, y: 50 })).toEqual({ north: 0, west: 200 });
  });
});

describe('measureDistance', () => {
  it('measures in yards', () => {
    expect(measureDistance(measureScale(box), { x: 10, y: 10 }, { x: 11, y: 12 })).toBe(50);
  });
});

describe('isInside', () => {
  it('includes the edges', () => {
    expect(isInside(box, { north: 1000, west: 200 })).toBe(true);
    expect(isInside(box, { north: 1001, west: 200 })).toBe(false);
    expect(isInside(box, { north: 0, west: 199 })).toBe(false);
  });
});
