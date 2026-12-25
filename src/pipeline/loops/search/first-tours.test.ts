import { describe, expect, it } from 'vitest';
import { listFirstTours } from './first-tours.ts';
import { HERB, LOTUS, type SketchedSite, createField, createRing } from '../samples.ts';

describe('listFirstTours', () => {
  it('stops once at each cluster of the whole zone first', () => {
    const clusters: readonly SketchedSite[] = [[20, 20], [50, 20], [50, 50], [20, 50]].flatMap(([x = 0, y = 0]) => [[x, y, HERB], [x + 1, y, HERB], [x, y + 1, HERB]] as const);
    const [whole] = listFirstTours(createField(clusters));
    expect(whole).toHaveLength(4);
    expect(new Set(whole?.map((site) => Math.floor(site / 3))).size).toBe(4);
  });

  it('starts from the sites themselves where a stop sees everything', () => {
    const tours = listFirstTours(createField([[50, 50, HERB], [51, 50, HERB], [52, 50, HERB], [53, 50, LOTUS]]));
    expect(tours[0]).toEqual([0, 1, 2, 3]);
    expect(tours).toHaveLength(2);
  });

  it('adds the areas around the richest sites', () => {
    const tours = listFirstTours(createField([...createRing(24, 30), [50, 80, LOTUS]]));
    expect(tours.length).toBeGreaterThan(3);
    expect(tours.slice(1).some((tour) => tour.length < (tours[0]?.length ?? 0) && tour.includes(24))).toBe(true);
  });

  it('has nothing for two sites', () => {
    expect(listFirstTours(createField([[50, 50, HERB], [60, 50, HERB]]))).toEqual([]);
  });
});
