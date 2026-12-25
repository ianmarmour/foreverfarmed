import { describe, expect, it } from 'vitest';
import { simplifyLine, smoothLine } from './line.ts';

const createLine = (...points: readonly (readonly [number, number])[]) => points.map(([x, y]) => ({ x, y }));

describe('simplifyLine', () => {
  it('leaves out the steps of a staircase', () => {
    expect(simplifyLine(createLine([0, 0], [10, 0], [10, 10], [20, 10], [20, 20]), 8)).toEqual(createLine([0, 0], [20, 20]));
  });
  it('keeps a real corner', () => {
    expect(simplifyLine(createLine([0, 0], [50, 2], [100, 0], [100, 100]), 8)).toEqual(createLine([0, 0], [100, 0], [100, 100]));
  });
  it('leaves a line without corners alone', () => expect(simplifyLine(createLine([0, 0], [5, 5]), 8)).toHaveLength(2));
});

describe('smoothLine', () => {
  const smoothed = smoothLine(createLine([0, 0], [100, 0], [100, 100]));

  it('keeps the ends', () => expect([smoothed[0], smoothed.at(-1)]).toEqual(createLine([0, 0], [100, 100])));
  it('rounds the corner off', () => expect(smoothed).not.toContainEqual({ x: 100, y: 0 }));
});
