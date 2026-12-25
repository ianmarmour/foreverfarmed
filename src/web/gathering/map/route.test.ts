import { describe, expect, it } from 'vitest';
import { createLoopRouteOptions, createNodeType } from '../../../../tst/samples.ts';
import { createLoopRoute, formatLine } from './route.ts';

describe('createLoopRoute', () => {
  it('spreads the time for gathering over the way to the next stop', () => {
    const { points, stops, end } = createLoopRoute(createLoopRouteOptions());

    expect(end).toBe(60);
    expect(stops).toEqual([{ time: 0, site: 0 }, { time: 30, site: 1 }]);
    expect(points.map(({ time }) => time)).toEqual([0, 30, 30, 60]);
  });

  it('keeps a stop at the same place as the next, and leaves out one without a place', () => {
    const [stop] = createLoopRouteOptions().path.stops;
    if (!stop) throw new Error('The loop has no stops.');
    const stops = [{ site: 5, gatherSeconds: 0, rideSeconds: 0, line: [1000, 2000] }, stop, { ...stop, site: 6, line: [] }];
    const route = createLoopRoute(createLoopRouteOptions({ path: { sitesInSight: [], stops } }));

    expect(route.stops).toEqual([{ time: 0, site: 5 }, { time: 0, site: 0 }]);
    expect(route.end).toBe(30);
  });

  it('names what can grow at each spot, and tells which ones the loop passes', () => {
    expect(createLoopRoute(createLoopRouteOptions()).spots).toEqual([
      { site: 0, x: 10, y: 20, isInSight: true, title: 'Can grow: Item 7' },
      { site: 1, x: 30, y: 20, isInSight: false, title: 'Can grow: Item 7' },
    ]);
  });

  it('names veins by their own names, and leaves out herbs', () => {
    const types = new Map([[1, createNodeType()], [2, createNodeType({ name: 'Copper Vein', profession: 'mining' })]]);
    const options = createLoopRouteOptions({ profession: 'mining', types });

    expect(createLoopRoute(options).spots.map(({ site, title }) => [site, title])).toEqual([[1, 'Can be: Copper Vein']]);
  });
});

it('writes a line as SVG does', () => expect(formatLine([{ x: 1, y: 2 }, { x: 3, y: 4 }])).toBe('1,2 3,4'));
