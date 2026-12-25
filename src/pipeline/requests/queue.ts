/** Numbers that wait for their turn. The one with the lowest key comes first. */
interface Queue {
  readonly push: (entry: number, key: number) => void;
  /** Takes the first number out, or returns null when none is left. */
  readonly pop: () => number | null;
  readonly clear: () => void;
}

/** The entries that a queue has room for at first. */
const FIRST_SIZE = 1 << 14;

/** Creates a queue as a binary heap, where each place comes before the two at twice its number. */
const createQueue = (): Queue => {
  let entries = new Int32Array(FIRST_SIZE);
  let keys = new Float64Array(FIRST_SIZE);
  let count = 0;
  const put = (index: number, entry: number, key: number): void => {
    entries[index] = entry;
    keys[index] = key;
  };
  const grow = (): void => {
    const [oldEntries, oldKeys] = [entries, keys];
    entries = new Int32Array(count * 2);
    keys = new Float64Array(count * 2);
    entries.set(oldEntries);
    keys.set(oldKeys);
  };
  const push = (entry: number, key: number): void => {
    if (count === entries.length) grow();
    let index = count;
    count += 1;
    for (let parent = (index - 1) >> 1; index > 0 && (keys[parent] ?? 0) > key; parent = (index - 1) >> 1) {
      put(index, entries[parent] ?? 0, keys[parent] ?? 0);
      index = parent;
    }
    put(index, entry, key);
  };
  const pop = (): number | null => {
    if (count === 0) return null;
    const [first, last, key] = [entries[0] ?? 0, entries[count - 1] ?? 0, keys[count - 1] ?? 0];
    count -= 1;
    let index = 0;
    for (let child = 1; child < count; child = index * 2 + 1) {
      if (child + 1 < count && (keys[child + 1] ?? 0) < (keys[child] ?? 0)) child += 1;
      if ((keys[child] ?? 0) >= key) break;
      put(index, entries[child] ?? 0, keys[child] ?? 0);
      index = child;
    }
    put(index, last, key);
    return first;
  };
  const clear = (): void => {
    count = 0;
  };
  return { push, pop, clear };
};

export { createQueue };
export type { Queue };
