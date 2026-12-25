import { describe, expect, it } from 'vitest';
import { applyChange, improveTour, listAdditions, listRemovals } from './loop-changes.ts';
import { measureTour } from './loop-hour.ts';
import { HERB, LOTUS, createField, createRing } from '../samples.ts';

describe('listRemovals', () => {
  it('leaves at least three stops', () => {
    expect(listRemovals([1, 2, 3])).toEqual([]);
    expect(listRemovals([1, 2, 3, 4, 5]).map(({ legCount }) => legCount)).toEqual([2, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
  });
});

describe('applyChange', () => {
  const tour = [10, 20, 30, 40];
  it.each([
    ['leaves out a stop', { first: 0, legCount: 2, stops: [] }, [10, 30, 40]],
    ['leaves out stops at both ends', { first: 2, legCount: 3, stops: [] }, [20, 30]],
    ['puts in a stop', { first: 1, legCount: 1, stops: [25] }, [10, 20, 25, 30, 40]],
    ['puts in a stop at the end', { first: 3, legCount: 1, stops: [45] }, [10, 20, 30, 40, 45]],
    ['moves a stop', { first: 3, legCount: 2, stops: [11] }, [11, 20, 30, 40]],
  ])('%s', (_, change, expected) => {
    expect(applyChange(tour, change)).toEqual(expected);
  });
});

describe('listAdditions', () => {
  it('puts in and moves stops to sites close by', () => {
    const field = createField([[20, 20, HERB], [40, 20, HERB], [30, 40, HERB], [30, 25, HERB]]);
    const changes = listAdditions(field, [0, 1, 2]);
    expect(changes).toHaveLength(6);
    expect(changes.every(({ stops }) => stops[0] === 3)).toBe(true);
  });
});

describe('improveTour', () => {
  it('goes to a rich site', () => {
    const field = createField([...createRing(3, 8), [80, 50, LOTUS], [80, 52, LOTUS]]);
    const tour = improveTour(field, measureTour(field, [0, 1, 2])) ?? [];
    expect(tour.some((stop) => stop >= 3)).toBe(true);
  });

  it('leaves out a long way when time is short', () => {
    const field = createField([...createRing(3, 9), [50, 90, HERB]], { layerSwaps: 100 });
    const start = measureTour(field, [0, 1, 3, 2]);
    const tour = improveTour(field, start) ?? [];
    expect(measureTour(field, tour).copper).toBeGreaterThan(start.copper);
    expect(tour).toEqual([0, 1, 2]);
  });

  it('finds nothing to change when everything is in sight', () => {
    const field = createField([[50, 50, HERB], [51, 50, HERB], [50, 51, HERB]]);
    expect(improveTour(field, measureTour(field, [0, 1, 2]))).toBeNull();
  });
});
