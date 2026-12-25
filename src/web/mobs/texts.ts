// What the page says about a mob.
import { HOUR, assumeRespawnSeconds, findLockoutHours } from '../../domain/farm.ts';
import { type PriceBook, findUsualPrice } from '../../domain/price.ts';
import type { Mob, PlaceKind } from '../../schema/mob.ts';
import { formatMoney } from '../text/money.ts';
import type { Names } from '../text/names.ts';
import { formatChance, formatCount, formatRate } from '../text/numbers.ts';
import { formatDuration } from '../text/time.ts';
import type { MobFarm } from './farms.ts';

/** A drop that makes a mob's gold less certain, and why. */
interface Risk {
  readonly itemId: number;
  readonly kind: 'Slow seller' | 'Price spike';
  readonly reason: string;
}

const PLACE_KINDS: Readonly<Record<PlaceKind, string>> = {
  world: 'Open world',
  dungeon: 'Dungeon',
  raid: 'Raid',
  battleground: 'Battleground',
  town: 'Town',
  unknown: 'Unknown location',
};
/** A boss that is in fewer runs than this isn't in every one. */
const EVERY_RUN = 0.95;
/** From this many on, the number in a run is an average. */
const SEVERAL = 1.5;

/** A mob's levels: `??` for one that shows a skull, `~` before estimated ones, and `?` when nobody knows. */
const formatLevels = ({ levels: { low, high }, isSkullLevel, isEstimated }: Pick<Mob, 'levels' | 'isSkullLevel' | 'isEstimated'>): string => {
  if (isSkullLevel) return '??';
  if (high === 0) return '?';
  return `${isEstimated ? '~' : ''}${low === high ? low : `${low}–${high}`}`;
};

/** How long a mob takes to come back, or null when nobody knows. */
const formatRespawn = ({ placeKind, place, respawnSeconds }: Mob): string | null => {
  if (placeKind === 'dungeon') return 'resets';
  if (placeKind === 'raid') return `${formatDuration(findLockoutHours(place) * HOUR)} lockout`;
  return respawnSeconds === null ? null : formatDuration(respawnSeconds);
};

const describeUnknownRespawn = ({ rank }: Mob): string => `Not in the 1.12 spawn tables: counted as ${formatDuration(assumeRespawnSeconds(rank))}`;

/** The kills an hour behind a mob's gold. */
const describePace = ({ killLimit, secondsPerKill, killsPerHour }: MobFarm, damagePerSecond: number): string => {
  const ownRate = HOUR / secondsPerKill;
  const damage = `${formatCount(damagePerSecond)} DPS`;
  return killLimit < ownRate
    ? `${formatRate(killLimit)} kills an hour: its spawns allow only that many (you could kill ${formatRate(ownRate)} at ${damage})`
    : `${formatRate(killsPerHour)} kills an hour at ${damage}, ${formatDuration(secondsPerKill)} a kill`;
};

/** The drops that make a mob's gold less certain than another's. */
const listRisks = ({ spike, slowSeller }: MobFarm, { listings }: PriceBook): readonly Risk[] => {
  const risks: Risk[] = [];
  if (slowSeller) {
    const sold = listings.get(slowSeller.itemId)?.unitsSoldPerDay ?? 0;
    risks.push({ itemId: slowSeller.itemId, kind: 'Slow seller', reason: `~${formatCount(sold)} sold a day` });
  }
  if (spike) {
    const listing = listings.get(spike.itemId);
    const usualPrice = (listing && findUsualPrice(listing)) ?? 0;
    risks.push({ itemId: spike.itemId, kind: 'Price spike', reason: `${formatMoney(listing?.price ?? null)} now, usually ${formatMoney(usualPrice)}` });
  }
  return risks;
};

/** Why a mob's gold is less certain than another's, one line for each reason. */
const describeRisks = (farm: MobFarm, book: PriceBook, { findItemName }: Names): string =>
  listRisks(farm, book)
    .map(({ itemId, kind, reason }) => `${kind}: ${findItemName(itemId)}, ${reason}${kind === 'Slow seller' ? ` (${farm.slowSeller?.amount}% of the gold)` : ''}`)
    .join('\n');

/** The drops that make a mob's gold less certain, and why each does, by item ID. */
const describeRiskyDrops = (farm: MobFarm, book: PriceBook): ReadonlyMap<number, string> => {
  const reasons = new Map<number, string>();
  for (const { itemId, kind, reason } of listRisks(farm, book)) {
    const line = `${kind}: ${reason}${kind === 'Slow seller' ? `, ${farm.slowSeller?.amount}% of this mob's gold` : ''}`;
    reasons.set(itemId, [reasons.get(itemId), line].filter(Boolean).join('\n'));
  }
  return reasons;
};

/** How many of a mob there are: in a run for one in a dungeon without known spawns, and everywhere for the others. */
const describeSpawns = ({ placeKind, spawnCount, spawnsUp, isEstimated }: Mob): string => {
  if (placeKind === 'dungeon' && (isEstimated || spawnCount === 0) && spawnsUp > 0) {
    if (spawnsUp < EVERY_RUN) return `in ${formatChance(spawnsUp * 100)} of runs`;
    return `${spawnsUp >= SEVERAL ? 'about ' : ''}${formatCount(spawnsUp)} a run`;
  }
  return spawnCount > 0 ? `${formatCount(spawnCount)} spawn${spawnCount === 1 ? '' : 's'}` : 'spawns unknown';
};

/** The line under a mob's name: where it is, its level, and what is special about it. */
const describeMob = (mob: Mob, { findMobName }: Names): string =>
  [
    `${mob.place} (${PLACE_KINDS[mob.placeKind]})`,
    `level ${formatLevels(mob)}`,
    describeSpawns(mob),
    mob.isFactionNpc && 'other faction only',
    mob.isEventOnly && 'world event only',
    findMobName(mob) !== mob.name && mob.name,
  ].filter(Boolean).join(' · ');

export { describeMob, describePace, describeRisks, describeRiskyDrops, describeUnknownRespawn, formatLevels, formatRespawn, listRisks };
export type { Risk };
