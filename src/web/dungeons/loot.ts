// The combined loot of a dungeon's bosses or trash, and what each item is worth.
import type { DungeonFarm } from '../../domain/dungeon.ts';
import { type PriceBook, findUnitPrice } from '../../domain/price.ts';
import type { LootOrder } from '../mobs/loot.ts';

/** An item in a dungeon's combined loot. */
interface PoolRow {
  readonly itemId: number;
  /** Units that a run gives the whole group. */
  readonly units: number;
  /** Copper that they are worth to the whole group. */
  readonly copper: number;
}

const listPool = (book: PriceBook, drops: ReadonlyMap<number, number>, order: LootOrder): readonly PoolRow[] =>
  [...drops]
    .map(([itemId, units]) => ({ itemId, units, copper: units * findUnitPrice(book, itemId) }))
    .toSorted((first, second) => (order === 'chance' ? second.units - first.units : 0) || second.copper - first.copper);

/** Turns copper that a run gives the whole group into what an hour gives one player. */
const calculateHourlyShare = ({ runsPerHour, groupSize }: DungeonFarm, copper: number): number => (copper * runsPerHour) / groupSize;

export { calculateHourlyShare, listPool };
export type { PoolRow };
