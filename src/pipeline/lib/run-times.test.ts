import { describe, expect, it } from 'vitest';
import { readTimes } from './run-times.ts';

const makePage = (range: string, runs: string): string =>
  `<style>p{}</style><h2>Median full clear</h2><p>Half of runs take <b>${range}</b> min</p><p>Run times use the ${runs} runs</p>`;

describe('readTimes', () => {
  it('reads the quicker quarter and the number of runs', () => {
    expect(readTimes(makePage('24 – 36', '1,204'))).toEqual([24, 1204]);
  });

  it('ignores a page with too few runs', () => {
    expect(readTimes(makePage('24 – 36', '12'))).toBeNull();
  });

  it('ignores a time no group could have', () => {
    expect(readTimes(makePage('2 – 4', '500'))).toBeNull();
  });

  it('ignores a page that says neither', () => {
    expect(readTimes('<p>Not found</p>')).toBeNull();
  });
});
