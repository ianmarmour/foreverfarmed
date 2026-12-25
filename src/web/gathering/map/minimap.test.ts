import { expect, it } from 'vitest';
import { findArea, findOpacity, hasView, listTiles } from './minimap.ts';

it.each([[1, 0], [2.5, 0], [3.75, 0.5], [40, 0.92]])('at zoom %d has the opacity %d', (zoom, opacity) => expect(findOpacity(zoom)).toBe(opacity));

it('is drawn for as much again on each side, as far as the map goes', () => {
  expect(findArea({ zoom: 10, x: 40, y: 0 })).toEqual({ x: 30, y: 0, span: 30 });
  expect(findArea({ zoom: 2, x: 40, y: 0 })).toEqual({ x: 0, y: 0, span: 100 });
});

it('is drawn again when the view leaves its area', () => {
  const area = { x: 30, y: 0, span: 30 };

  expect(hasView(area, { zoom: 10, x: 50, y: 5 })).toBe(true);
  expect(hasView(area, { zoom: 10, x: 51, y: 5 })).toBe(false);
});

it('is put together from squares around the middle of the continent', () => {
  const yards = 1600 / 3;
  const tiles = listTiles({ x: 0, y: 0, span: 50 }, [0, 0, 2 * yards, 2 * yards]);

  expect(tiles).toContainEqual({ name: '30_30', x: 0, y: 0, width: 50, height: 50 });
  expect(tiles.map(({ name }) => name)).toEqual(['29_29', '29_30', '29_31', '30_29', '30_30', '30_31', '31_29', '31_30', '31_31']);
});
