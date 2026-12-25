// Compares the site's drop rates with what players saw.
import { sumBy } from '../../domain/statistics.ts';
import type { Item } from '../../schema/item.ts';
import type { LootPool, Mob } from '../../schema/mob.ts';
import { measureSurprise } from '../loot/pools/rates.ts';
import type { DropTables, RecordedMob } from '../sources/drop-tables.ts';

/** The loot tables of the site. */
interface PublishedLoot {
  readonly items: ReadonlyMap<number, Item>;
  readonly mobs: readonly Mob[];
  readonly pools: ReadonlyMap<number, LootPool>;
}

/** What players saw of an item of a mob. */
interface RateCheck {
  readonly mob: string;
  readonly item: string;
  /** The part of the corpses that should give it by the site's table, and the part that did. */
  readonly expected: number;
  readonly seen: number;
  readonly drops: number;
  readonly corpses: number;
  /** How badly the site's rate explains the drops. */
  readonly surprise: number;
}

/** The rates that players' corpses rule out. */
interface RateReport {
  readonly checkedCount: number;
  readonly tooHigh: readonly RateCheck[];
  readonly tooLow: readonly RateCheck[];
  /** Items that players saw drop, and that the mob's table leaves out. */
  readonly missing: readonly RateCheck[];
}

/** The corpses that say something about a mob. */
const ENOUGH_CORPSES = 30;
/** From this on, the chance that a rate explains what players saw is about 1 in 160,000. */
const RULED_OUT = 12;
const ENOUGH_DROPS = 3;

const describeItem = (items: PublishedLoot['items'], itemId: number): string => `${items.get(itemId)?.name ?? 'item'} (${itemId})`;

const describeMob = ({ name, id }: Mob): string => `${name} (${id})`;

const countDrops = ({ groups }: RecordedMob): ReadonlyMap<number, number> => {
  const drops = new Map<number, number>();
  for (const { items } of groups) for (const [itemId, count] of items) drops.set(itemId, (drops.get(itemId) ?? 0) + count.drops);
  return drops;
};

/** Compares every rate of one mob, or gives nothing when too few of its corpses are on record. */
const checkMob = (mob: Mob, { items, pools }: PublishedLoot, { mobs, questItemIds }: DropTables): Pick<RateReport, 'missing'> & { readonly checks: readonly RateCheck[] } => {
  const recorded = mobs.get(mob.id);
  const corpses = sumBy(recorded?.groups ?? [], ({ opened }) => opened);
  if (!recorded || corpses < ENOUGH_CORPSES) return { checks: [], missing: [] };
  const kills = sumBy(recorded.groups, (group) => group.kills);
  const lootShare = kills > 0 ? Math.min(1, sumBy(recorded.groups, (group) => group.corpses) / kills) : 1;
  const drops = countDrops(recorded);
  const listed = pools.get(mob.id)?.drops ?? [];
  const createCheck = (itemId: number, expected: number): RateCheck => {
    const seen = drops.get(itemId) ?? 0;
    return { mob: describeMob(mob), item: describeItem(items, itemId), expected, seen: seen / corpses, drops: seen, corpses, surprise: measureSurprise(seen, corpses, expected) };
  };
  const known = listed.filter(({ itemId, isQuestOnly, isRateUnknown }) => !isQuestOnly && !isRateUnknown && !questItemIds.has(itemId));
  const listedIds = new Set(listed.map(({ itemId }) => itemId));
  const missing = [...drops].filter(([itemId, count]) => count >= ENOUGH_DROPS && !listedIds.has(itemId) && items.has(itemId) && !questItemIds.has(itemId));
  return { checks: known.map(({ itemId, chance }) => createCheck(itemId, Math.min(1, chance / 100 / lootShare))), missing: missing.map(([itemId]) => createCheck(itemId, 0)) };
};

const checkRates = (loot: PublishedLoot, recorded: DropTables): RateReport => {
  const reports = loot.mobs.map((mob) => checkMob(mob, loot, recorded));
  const checks = reports.flatMap((report) => report.checks);
  const ruledOut = checks.filter(({ surprise }) => surprise >= RULED_OUT).toSorted((first, second) => second.surprise - first.surprise);
  return {
    checkedCount: checks.length,
    tooHigh: ruledOut.filter(({ seen, expected }) => seen < expected),
    tooLow: ruledOut.filter(({ seen, expected }) => seen >= expected),
    missing: reports.flatMap((report) => report.missing).toSorted((first, second) => second.drops - first.drops),
  };
};

export { ENOUGH_CORPSES, checkRates, describeItem, describeMob };
export type { PublishedLoot, RateCheck, RateReport };
