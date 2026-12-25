import { expect, it } from 'vitest';
import { findNextSite, findRider, findRiderPoint, listDone } from './rider.ts';
import { formatLine } from './route.ts';

const points = [{ x: 0, y: 0, time: 0 }, { x: 100, y: 0, time: 10 }, { x: 100, y: 100, time: 20 }];
const scale = { x: 1, y: 1 };

it('is between two points', () => expect(findRiderPoint(points, 5)).toEqual({ x: 50, y: 0 }));
it('stays at the end when the lap is over', () => expect(findRiderPoint(points, 99)).toEqual({ x: 100, y: 100 }));
it('is at the corner of a map without a line', () => expect(findRiderPoint([], 5)).toEqual({ x: 0, y: 0 }));
it.each([[0, 0], [5, 0], [15, 90]])('faces where it rides after %i s', (time, angle) => expect(findRider(points, time, scale).angle).toBeCloseTo(angle));
it('faces the next lap at the end', () => expect(findRider([...points, { x: 0, y: 0, time: 30 }], 30, scale).angle).toBeCloseTo(0));
it('leaves the line behind it', () => expect(formatLine(listDone(points, 12))).toBe('0,0 100,0 100,20'));

it('gets to the next stop, and to the first one at the end', () => {
  const stops = [{ time: 0, site: 4 }, { time: 10, site: 9 }];

  expect([0, 10, 20].map((time) => findNextSite(stops, time))).toEqual([9, 4, 4]);
  expect(findNextSite([], 0)).toBeNull();
});
