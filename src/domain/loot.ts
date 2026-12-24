// What a mob's loot is worth.
import type { KillValue, MobValue } from '../schema/market.ts';
import type { Drop, LootPool, Mob } from '../schema/mob.ts';
import { type PriceBook, calculateEarnings } from './price.ts';

/** How much of an item many kills give. */
interface DropTotal {
  readonly units: number;
  /** Percent of kills that give it, from the table where it is likeliest. */
  readonly chance: number;
}

/** Mob values are per this many kills, so that rare drops keep their precision when they are rounded. */
const KILLS = 100;
const TOP_DROPS = 3;

/** Whether a drop counts toward a mob's gold. Quest items don't sell. */
const isCounted = (drop: Drop, minimumChance: number): boolean => !drop.isQuestOnly && drop.units > 0 && drop.chance >= minimumChance;

/** An item that is both a drop and a skin is counted once, because both share one day's sales. */
const addUpDrops = (tables: readonly (readonly Drop[])[], minimumChance: number): ReadonlyMap<number, DropTotal> => {
  const totals = new Map<number, DropTotal>();
  for (const drop of tables.flat()) {
    if (!isCounted(drop, minimumChance)) continue;
    const { units, chance } = totals.get(drop.itemId) ?? { units: 0, chance: 0 };
    totals.set(drop.itemId, { units: units + drop.units * KILLS, chance: Math.max(chance, drop.chance) });
  }
  return totals;
};

/** What 100 kills earn from these tables, without coin. */
const valueDrops = (book: PriceBook, tables: readonly (readonly Drop[])[], minimumChance: number): KillValue => {
  const lines = [...addUpDrops(tables, minimumChance)].map(([itemId, { units, chance }]) => ({ itemId, chance, ...calculateEarnings(book, itemId, units) }));
  const topDrops = lines
    .filter((line) => line.fromAuctions > 0)
    .toSorted((first, second) => second.fromAuctions - first.fromAuctions)
    .slice(0, TOP_DROPS)
    .map(({ itemId, chance }) => ({ itemId, chance }));
  return {
    total: lines.reduce((total, line) => total + line.total, 0),
    fromAuctions: lines.reduce((total, line) => total + line.fromAuctions, 0),
    topDrops,
  };
};

/** What 100 kills of a mob earn, counting only drops of at least `minimumChance` percent. */
const valueMob = (book: PriceBook, mob: Mob, pool: Pick<LootPool, 'drops' | 'skins'>, minimumChance: number): MobValue => {
  const drops = valueDrops(book, [pool.drops], minimumChance);
  const loot = { ...drops, total: mob.coin * KILLS + drops.total };
  if (pool.skins.length === 0) return { mobId: mob.id, loot, skinning: null };
  const both = valueDrops(book, [pool.drops, pool.skins], minimumChance);
  const skinning = { total: both.total - drops.total, fromAuctions: both.fromAuctions - drops.fromAuctions, topDrops: both.topDrops };
  return { mobId: mob.id, loot, skinning };
};

/** What 100 kills earn with or without skinning the corpses. */
const totalValue = ({ loot, skinning }: MobValue, includesSkinning: boolean): KillValue =>
  includesSkinning && skinning
    ? { total: loot.total + skinning.total, fromAuctions: loot.fromAuctions + skinning.fromAuctions, topDrops: skinning.topDrops }
    : loot;

export { KILLS, isCounted, totalValue, valueMob };
