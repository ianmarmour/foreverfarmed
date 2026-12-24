/** The middle value, or the higher of the two middle ones. */
const findMedian = (values: readonly number[]): number | null => values.toSorted((first, second) => first - second)[values.length >> 1] ?? null;

const sumBy = <Entry>(entries: Iterable<Entry>, measure: (entry: Entry) => number): number => {
  let total = 0;
  for (const entry of entries) total += measure(entry);
  return total;
};

/** Adds an amount to the total kept for an item. */
const addTo = (totals: Map<number, number>, itemId: number, amount: number): void => {
  totals.set(itemId, (totals.get(itemId) ?? 0) + amount);
};

export { addTo, findMedian, sumBy };
