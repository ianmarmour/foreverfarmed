import { describe, expect, it } from 'vitest';
import { createNearestTour, shortenTour, untangleTour } from './tour-order.ts';

/** Stops at even distances on a circle that is 100 long. */
const createCircle = (count: number) => {
  const findPlace = (stop: number): readonly [number, number] => [Math.cos((2 * Math.PI * stop) / count), Math.sin((2 * Math.PI * stop) / count)];
  const measureBetween = (first: number, second: number): number => {
    const [from, to] = [findPlace(first), findPlace(second)];
    return Math.hypot(from[0] - to[0], from[1] - to[1]);
  };
  const listClosest = (stop: number): readonly number[] => [1, -1, 2, -2, 3, -3].map((offset) => (stop + offset + count) % count);
  const measure = (tour: readonly number[]): number => tour.reduce((total, stop, index) => total + measureBetween(stop, tour[(index + 1) % tour.length] ?? stop), 0);
  return { measureBetween, listClosest, measure, stops: Array.from({ length: count }, (_, stop) => stop) };
};

describe('createNearestTour', () => {
  it('always goes on to the closest stop', () => {
    expect(createNearestTour([5, 1, 9, 6, 2], (first, second) => Math.abs(first - second))).toEqual([5, 6, 9, 2, 1]);
  });
});

describe('untangleTour', () => {
  it('removes crossings', () => {
    const { measureBetween, measure, stops } = createCircle(8);
    expect(measure(untangleTour([0, 5, 2, 7, 4, 1, 6, 3], measureBetween, null))).toBeCloseTo(measure(stops));
  });

  it('leaves loops with a few stops alone', () => {
    const { measureBetween } = createCircle(4);
    expect(untangleTour([0, 2, 1, 3], measureBetween, null)).toEqual([0, 2, 1, 3]);
  });

  it('looks only at close stops on long loops', () => {
    const { measureBetween, listClosest, measure, stops } = createCircle(300);
    const tangled = [...stops.slice(0, 50), ...stops.slice(50, 53).reverse(), ...stops.slice(53, 200), ...stops.slice(200, 230).reverse(), ...stops.slice(230)];
    const untangled = untangleTour(tangled, measureBetween, listClosest);
    expect(measure(untangled)).toBeCloseTo(measure(stops));
    expect(untangled.toSorted((first, second) => first - second)).toEqual(stops);
  });
});

describe('shortenTour', () => {
  it('moves stops to where they fit', () => {
    const { measureBetween, measure, stops } = createCircle(12);
    const shortened = shortenTour([0, 1, 2, 8, 7, 3, 4, 5, 6, 9, 10, 11], measureBetween);
    expect(measure(shortened)).toBeCloseTo(measure(stops));
    expect(shortened).toHaveLength(12);
  });
});
