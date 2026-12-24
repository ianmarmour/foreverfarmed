// What a mob's loot is worth.
import type { KillValue, MobValue } from '../schema/market.ts';
import type { Drop, LootPool, Mob } from '../schema/mob.ts';
import { type Earnings, type PriceBook, calculateEarnings } from './price.ts';
import { sumBy } from './statistics.ts';

/** How much of an item many kills give. */
interface DropTotal {
  readonly itemId: number;
  readonly units: number;
  /** Percent of kills that give it, from the table where it is likeliest. */
  readonly chance: number;
}

/** What 100 kills give. It doesn't depend on prices, so it can be worked out once for every auction house. */
interface KillDrops {
  readonly drops: readonly DropTotal[];
  /** Drops and skins together, or null for a mob without skins. */
  readonly withSkins: readonly DropTotal[] | null;
}

/** A drop and what it earns. */
interface PricedDrop {
  readonly drop: DropTotal;
  readonly earnings: Earnings;
}

/** Mob values are per this many kills, so that rare drops keep their precision when they are rounded. */
const KILLS = 100;
const TOP_DROPS = 3;

/** Whether a drop counts toward a mob's gold. Quest items don't sell. */
const isCounted = (drop: Drop, minimumChance: number): boolean => !drop.isQuestOnly && drop.units > 0 && drop.chance >= minimumChance;

/** An item that is both a drop and a skin is counted once, because both share one day's sales. */
const addUpDrops = (table: readonly Drop[], minimumChance: number): readonly DropTotal[] => {
  const totals = new Map<number, DropTotal>();
  for (const drop of table) {
    if (!isCounted(drop, minimumChance)) continue;
    const { itemId } = drop;
    const { units, chance } = totals.get(itemId) ?? { units: 0, chance: 0 };
    totals.set(itemId, { itemId, units: units + drop.units * KILLS, chance: Math.max(chance, drop.chance) });
  }
  return [...totals.values()];
};

/** What 100 kills give, counting only drops of at least `minimumChance` percent. */
const addUpKills = ({ drops, skins }: Pick<LootPool, 'drops' | 'skins'>, minimumChance: number): KillDrops => ({
  drops: addUpDrops(drops, minimumChance),
  withSkins: skins.length > 0 ? addUpDrops([...drops, ...skins], minimumChance) : null,
});

const priceDrops = (book: PriceBook, drops: readonly DropTotal[]): readonly PricedDrop[] =>
  drops.map((drop) => ({ drop, earnings: calculateEarnings(book, drop.itemId, drop.units) }));

/** What these drops earn together, without coin. */
const addUpValue = (priced: readonly PricedDrop[]): KillValue => ({
  total: sumBy(priced, ({ earnings }) => earnings.total),
  fromAuctions: sumBy(priced, ({ earnings }) => earnings.fromAuctions),
  topDrops: priced
    .filter(({ earnings }) => earnings.fromAuctions > 0)
    .toSorted((first, second) => second.earnings.fromAuctions - first.earnings.fromAuctions)
    .slice(0, TOP_DROPS)
    .map(({ drop: { itemId, chance } }) => ({ itemId, chance })),
});

/** What 100 kills of a mob earn, from its priced drops and from the same with its skins. */
const valueKills = (mob: Mob, drops: readonly PricedDrop[], withSkins: readonly PricedDrop[] | null): MobValue => {
  const value = addUpValue(drops);
  const loot = { ...value, total: mob.coin * KILLS + value.total };
  if (!withSkins) return { mobId: mob.id, loot, skinning: null };
  const both = addUpValue(withSkins);
  const skinning = { total: both.total - value.total, fromAuctions: both.fromAuctions - value.fromAuctions, topDrops: both.topDrops };
  return { mobId: mob.id, loot, skinning };
};

/** What 100 kills of a mob earn, counting only drops of at least `minimumChance` percent. */
const valueMob = (book: PriceBook, mob: Mob, pool: Pick<LootPool, 'drops' | 'skins'>, minimumChance: number): MobValue => {
  const { drops, withSkins } = addUpKills(pool, minimumChance);
  return valueKills(mob, priceDrops(book, drops), withSkins && priceDrops(book, withSkins));
};

/** What 100 kills earn with or without skinning the corpses. */
const totalValue = ({ loot, skinning }: MobValue, includesSkinning: boolean): KillValue =>
  includesSkinning && skinning
    ? { total: loot.total + skinning.total, fromAuctions: loot.fromAuctions + skinning.fromAuctions, topDrops: skinning.topDrops }
    : loot;

export { KILLS, addUpKills, isCounted, priceDrops, totalValue, valueKills, valueMob };
export type { DropTotal, KillDrops, PricedDrop };
