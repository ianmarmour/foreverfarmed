import { expect, it } from 'vitest';
import { centerView, findCenter, fitView, limitView, zoomView } from './view.ts';

const fit = { zoom: 2, x: 20, y: 20 };

it('has a whole loop in the middle', () => {
  const view = fitView([{ x: 4000, y: 4000 }, { x: 6000, y: 5000 }]);

  expect(findCenter(view)).toEqual({ x: 50, y: 45 });
  expect(100 / view.zoom).toBeCloseTo(27);
});
it('never opens closer than eight times', () => expect(fitView([{ x: 5000, y: 5000 }, { x: 5001, y: 5001 }]).zoom).toBe(8));
it('shows the whole map without a loop', () => expect(fitView([])).toEqual({ zoom: 1, x: 0, y: 0 }));
it('is back to the loop when it is zoomed out', () => expect(limitView({ zoom: 1.5, x: 0, y: 0 }, fit, false)).toEqual(fit));
it('stops at the edge of the map', () => expect(limitView({ zoom: 4, x: 90, y: 60 }, fit, false)).toEqual({ zoom: 4, x: 75, y: 60 }));
it('goes past the edge with a rider there', () => expect(limitView(centerView(4, { x: 100, y: 50 }), fit, true)).toEqual({ zoom: 4, x: 87.5, y: 37.5 }));
it('keeps the place under the pointer when it zooms', () => {
  const { zoom, x } = zoomView({ zoom: 2, x: 10, y: 10 }, 2, { x: 0.25, y: 0.25 });

  expect([zoom, x + 25 / zoom]).toEqual([4, 22.5]);
});
