import { describe, expect, it } from 'vitest';
import { HERB, SETTINGS, createField } from './samples.ts';
import type { SketchedSite } from './samples.ts';

/** Two stops 300 yards apart, and other sites next to the way. */
const createWay = (...others: readonly SketchedSite[]) => createField([[20, 50, HERB], [50, 50, HERB], ...others]);

describe('findWaySites', () => {
  it('sees the ends of a way, and what is up to 100 yards away', () => {
    const { listSeen } = createWay([35, 59, HERB], [35, 61, HERB], [59, 50, HERB]);
    expect(listSeen(0, 1).map(({ site }) => site)).toEqual([0, 1, 2, 4]);
    expect(listSeen(0, 1).slice(0, 2).map(({ seconds }) => seconds)).toEqual([0, 0]);
  });

  it('counts at least the time that the ways to a site add', () => {
    const [, , detour] = createWay([59, 50, HERB]).listSeen(0, 1);
    expect(detour?.seconds).toBeCloseTo((2 * 90) / SETTINGS.speed);
  });

  it('bends off to a site only when it comes into sight', () => {
    const [, , detour] = createWay([35, 58, HERB]).listSeen(0, 1);
    expect(detour?.seconds).toBeCloseTo((2 * (100 - 60)) / SETTINGS.speed);
  });

  it('gives the same answer in both directions', () => {
    const { listSeen } = createWay([35, 59, HERB]);
    expect(listSeen(1, 0)).toBe(listSeen(0, 1));
  });
});
