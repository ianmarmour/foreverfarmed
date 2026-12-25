/** The whole numbers from 0 up to but not including `end`. */
const countTo = (end: number): readonly number[] => Array.from({ length: end }, (_, index) => index);

const splitIntoBatches = <Entry>(entries: readonly Entry[], size: number): readonly (readonly Entry[])[] =>
  countTo(Math.ceil(entries.length / size)).map((batch) => entries.slice(batch * size, (batch + 1) * size));

/** Runs a task for every entry, a few at a time. */
const runInBatches = async <Entry, Result>(entries: readonly Entry[], size: number, task: (entry: Entry) => Promise<Result>): Promise<readonly Result[]> => {
  const results: Result[] = [];
  for (const batch of splitIntoBatches(entries, size)) results.push(...(await Promise.all(batch.map(task))));
  return results;
};

export { countTo, runInBatches, splitIntoBatches };
