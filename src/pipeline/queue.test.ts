import { describe, expect, it } from 'vitest';
import { createQueue } from './queue.ts';

const takeAll = ({ pop }: ReturnType<typeof createQueue>): readonly number[] => {
  const taken: number[] = [];
  for (let entry = pop(); entry !== null; entry = pop()) taken.push(entry);
  return taken;
};

describe('createQueue', () => {
  it('gives the entry with the lowest key first', () => {
    const queue = createQueue();
    for (const [entry, key] of [[1, 5], [2, 0.5], [3, 9], [4, 2], [2, 7]] as const) queue.push(entry, key);
    expect(takeAll(queue)).toEqual([2, 4, 1, 2, 3]);
  });

  it('grows with its entries', () => {
    const queue = createQueue();
    const entries = Array.from({ length: 40_000 }, (_, index) => (index * 7919) % 40_000);
    for (const entry of entries) queue.push(entry, entry);
    expect(takeAll(queue)).toEqual(entries.toSorted((first, second) => first - second));
  });

  it('starts over when it is cleared', () => {
    const queue = createQueue();
    queue.push(1, 1);
    queue.clear();
    expect(queue.pop()).toBeNull();
  });
});
