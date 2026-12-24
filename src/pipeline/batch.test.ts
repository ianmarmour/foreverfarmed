import { describe, expect, it } from 'vitest';
import { countTo, runInBatches, splitIntoBatches } from './batch.ts';

describe('splitIntoBatches', () => {
  it('leaves the rest in the last batch', () => {
    expect(splitIntoBatches(countTo(5), 2)).toEqual([[0, 1], [2, 3], [4]]);
    expect(splitIntoBatches([], 2)).toEqual([]);
  });
});

describe('runInBatches', () => {
  it('keeps the order and never runs more than the size at once', async () => {
    let running = 0;
    let most = 0;
    const results = await runInBatches(countTo(7), 3, async (entry) => {
      running += 1;
      most = Math.max(most, running);
      await Promise.resolve();
      running -= 1;
      return entry * 2;
    });

    expect(results).toEqual([0, 2, 4, 6, 8, 10, 12]);
    expect(most).toBe(3);
  });
});
