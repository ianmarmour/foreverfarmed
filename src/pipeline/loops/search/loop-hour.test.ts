import { describe, expect, it } from 'vitest';
import { chooseDirection, isWorthwhile, measureNext, measureTour } from './loop-hour.ts';
import { HERB, LOTUS, createField } from '../samples.ts';

/** A triangle whose sides are 300, 400, and 500 yards long, and a lotus next to the longest one. */
const field = createField([[20, 20, HERB], [50, 20, HERB], [20, 60, HERB], [38, 42, LOTUS]]);

describe('measureTour', () => {
  it('counts a lap with the stops for what is up', () => {
    const { rideSeconds, lapSeconds, nodesInSight, copper } = measureTour(field, [0, 1, 2]);
    expect(rideSeconds).toBeCloseTo(70 + (field.measureWay(1, 2)));
    expect(lapSeconds).toBeGreaterThan(rideSeconds);
    expect(nodesInSight).toEqual([1.5, 0.5]);
    expect(copper).toBeGreaterThan(100_000);
  });

  it('knows where each site is in sight from', () => {
    const { detours, tour } = measureTour(field, [0, 1, 2]);
    expect(tour).toEqual([0, 1, 2]);
    expect([...detours.keys()].toSorted()).toEqual([0, 1, 2, 3]);
    expect(detours.get(1)?.map(({ seconds, leg }) => [seconds, leg])).toEqual([[0, 0], [0, 1]]);
    expect(detours.get(3)?.[0]?.leg).toBe(1);
  });

  it('estimates more for more nodes, and for shorter laps', () => {
    const { estimate, estimateShorter, nodesInSight, copper } = measureTour(field, [0, 1, 2]);
    expect(estimate(0, 1.5) + estimate(1, nodesInSight[1] ?? 0)).toBeCloseTo(copper, -2);
    expect(estimate(0, 0.5)).toBeLessThan(estimate(0, 1));
    expect(estimateShorter(0, 1.5)).toBeGreaterThanOrEqual(estimate(0, 1.5));
    expect(estimate(9, 1)).toBe(0);
  });
});

describe('measureNext', () => {
  it('leaves nodes that are not worth their time', () => {
    const before = measureTour(field, [0, 1, 2]);
    const picky = measureNext(field, [0, 1, 2], { ...before, leastPay: 9000, secondPay: 9000 });
    expect(picky.nodesInSight).toEqual([0, 0.5]);
    expect(measureNext(field, [0, 1, 2], { ...before, leastPay: 9000, secondPay: 0 }).nodesInSight).toEqual([1.5, 0.5]);
  });
});

describe('chooseDirection', () => {
  it('turns around when that is quicker', () => {
    const slope = { ...field, measureWay: (from: number, to: number) => ((to - from + 3) % 3 === 1 ? 50 : 10) };
    expect(chooseDirection(slope, [0, 1, 2])).toEqual([2, 1, 0]);
    expect(chooseDirection(field, [0, 1, 2])).toEqual([0, 1, 2]);
  });
});

describe('isWorthwhile', () => {
  it('compares what a node earns with its time', () => {
    const pool = { nodeId: 1, nodesUp: 1, respawnSeconds: 300, copper: 100 };
    expect([isWorthwhile(pool, 10, 10), isWorthwhile(pool, 11, 10), isWorthwhile({ ...pool, copper: 0 }, 1, 0), isWorthwhile(undefined, 1, 0)]).toEqual([true, false, false, false]);
  });
});
