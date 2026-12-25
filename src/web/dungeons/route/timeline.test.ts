import { describe, expect, it } from 'vitest';
import { createPoint, createRoutePull, createStraightRoute } from '../../../../tst/samples.ts';
import type { RouteDot } from './route.ts';
import { countDone, createTimeline, findGroup, findPart, isFighting } from './timeline.ts';

const createDot = (east: number, south = 0): RouteDot => ({ point: createPoint(east, south), isBoss: false, name: 'Ghoul' });
const route = createStraightRoute({ pulls: [createRoutePull({ at: 4, dots: [createDot(40)] }), createRoutePull({ at: 10, dots: [createDot(100)] })] });
const timeline = createTimeline(route);

describe('a run', () => {
  it.each([
    ['starts at the entrance', 0, 0],
    ['walks to the first pull', 20, 20],
    ['stands still while it fights', 45, 40],
    ['walks on', 80, 70],
    ['ends at the last pull', 120, 100],
  ])('%s', (_, time, east) => {
    expect(timeline.end).toBe(120);
    expect(findGroup(timeline, time)?.point.east).toBeCloseTo(east);
  });

  it('knows what is over and when it fights', () => {
    expect([0, 49, 50, 120].map((time) => countDone(timeline, time))).toEqual([0, 0, 1, 2]);
    expect([39, 40, 49, 50].map((time) => isFighting(timeline, time))).toEqual([false, true, true, false]);
  });

  it('passes a pull beside the way in a bend', () => {
    const { track } = createTimeline(createStraightRoute({ pulls: [createRoutePull({ at: 5, dots: [createDot(50, 20)] })] }));

    expect([...new Set(track.map(({ point: { east, south } }) => `${east},${south}`))]).toEqual(['0,0', '10,0', '20,0', '50,20', '80,0', '90,0', '100,0']);
  });

  it('is nowhere without a way', () => expect(findGroup(createTimeline(createStraightRoute({ way: [], walkSeconds: [] })), 0)).toBeNull());
});

it('finds the part of the map for each point of the way', () => {
  expect([0, 3, 4, 10].map((at) => findPart([0, 4], at))).toEqual([0, 0, 1, 1]);
});
