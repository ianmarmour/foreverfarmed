// What the page says about a mob.
import { HOUR, assumeRespawnSeconds, findLockoutHours } from '../../domain/farm.ts';
import { type PriceBook, findUsualPrice } from '../../domain/price.ts';
import type { Mob } from '../../schema/mob.ts';
import { formatMoney } from '../text/money.ts';
import type { Names } from '../text/names.ts';
import { formatCount, formatRate } from '../text/numbers.ts';
import { formatDuration } from '../text/time.ts';
import type { MobFarm } from './farms.ts';

/** A drop that makes a mob's gold less certain, and why. */
interface Risk {
  readonly itemId: number;
  readonly kind: 'Slow seller' | 'Price spike';
  readonly reason: string;
}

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

export { describePace, describeRisks, describeUnknownRespawn, formatLevels, formatRespawn, listRisks };
export type { Risk };
