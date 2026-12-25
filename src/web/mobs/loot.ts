// The rows of a mob's loot table and what each is worth.
import { KILLS } from '../../domain/loot.ts';
import { type Earnings, type PriceBook, calculateEarnings } from '../../domain/price.ts';
import type { Drop } from '../../schema/mob.ts';

/** How a loot table is sorted. */
type LootOrder = 'value' | 'chance';

/** An item in a loot table. */
interface LootRow {
  readonly drop: Drop;
  /** What 100 kills of it earn. */
  readonly earnings: Earnings;
  /** Whether it is under the player's minimum chance, so that it doesn't count. */
  readonly isLeftOut: boolean;
}

const NO_EARNINGS: Earnings = { total: 0, fromAuctions: 0 };

const priceDrop = (book: PriceBook, drop: Drop, minimumChance: number): LootRow => ({
  drop,
  earnings: drop.isQuestOnly ? NO_EARNINGS : calculateEarnings(book, drop.itemId, drop.units * KILLS),
  isLeftOut: !drop.isQuestOnly && drop.chance < minimumChance,
});

const compareValues = (first: LootRow, second: LootRow): number => second.earnings.total - first.earnings.total;
const compareChances = (first: LootRow, second: LootRow): number => second.drop.chance - first.drop.chance;

/** The rows of a loot table, sorted by one measure and then by the other. */
const listLoot = (book: PriceBook, drops: readonly Drop[], minimumChance: number, order: LootOrder): readonly LootRow[] => {
  const [compare, compareTied] = order === 'chance' ? [compareChances, compareValues] : [compareValues, compareChances];
  return drops
    .map((drop) => priceDrop(book, drop, minimumChance))
    .toSorted((first, second) => compare(first, second) || compareTied(first, second));
};

export { listLoot };
export type { LootOrder, LootRow };
