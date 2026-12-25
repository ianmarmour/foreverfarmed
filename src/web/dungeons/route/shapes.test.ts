import { expect, it } from 'vitest';
import { findHull } from './shapes.ts';

it('goes around the outermost points once, clockwise', () => {
  const corners = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];

  expect(findHull([{ x: 5, y: 5 }, ...corners.toReversed(), { x: 5, y: 0 }])).toEqual(corners);
});

it('keeps one or two points as they are, in order', () => {
  expect(findHull([{ x: 3, y: 1 }])).toEqual([{ x: 3, y: 1 }]);
  expect(findHull([{ x: 3, y: 1 }, { x: 1, y: 2 }])).toEqual([{ x: 1, y: 2 }, { x: 3, y: 1 }]);
});
