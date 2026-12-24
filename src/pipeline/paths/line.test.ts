import { describe, expect, it } from 'vitest';
import { type LinePoint, createLineBook, simplifyLine } from './line.ts';

describe('simplifyLine', () => {
  it('keeps the corners', () => {
    const line: readonly LinePoint[] = [[0, 0], [10, 1], [20, 0], [30, 30], [40, 60], [41, 61]];
    expect(simplifyLine(line)).toEqual([[0, 0], [20, 0], [41, 61]]);
  });

  it('keeps a line of one point', () => {
    expect(simplifyLine([[1, 1]])).toEqual([[1, 1]]);
  });
});

describe('createLineBook', () => {
  it('shares lines that are the same', () => {
    const { lines, add } = createLineBook();
    expect([add([[0, 0], [5, 5], [10, 10]]), add([[3, 4]]), add([[0, 0], [10, 10]])]).toEqual([0, 1, 0]);
    expect(lines).toEqual([[0, 0, 10, 10], [3, 4]]);
  });
});
