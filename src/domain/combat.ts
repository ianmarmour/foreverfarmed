// How long fights and travel take, and how much a pull hurts.
import type { Fighter } from '../schema/pull.ts';

/** The part of a mob that matters in a fight. */
type Opponent = Pick<Fighter, 'health' | 'damagePerSecond'>;

/** Yards a second on foot. */
const WALK_SPEED = 7;
/** Yards a second on a normal mount, which takes longer to summon than a travel form takes to enter. */
const MOUNT_SPEED = 11;
const SUMMON_SECONDS = 3;
const SHIFT_SECONDS = 1.5;
/** Seconds to loot a corpse and pull the next mob. */
const LOOT_SECONDS = 3;

/** Seconds until a player is moving at this speed again after a stop. */
const findRemountSeconds = (speed: number): number => {
  if (speed <= WALK_SPEED) return 0;
  return speed >= MOUNT_SPEED ? SUMMON_SECONDS : SHIFT_SECONDS;
};

/** Seconds to the next spawn point: on foot, or mounting up first when that is quicker. */
const calculateTravelSeconds = (yards: number, speed: number): number => {
  if (yards <= 0) return 0;
  const walking = yards / WALK_SPEED;
  return speed > WALK_SPEED ? Math.min(walking, findRemountSeconds(speed) + yards / speed) : walking;
};

const measureThreat = ({ health, damagePerSecond }: Opponent): number => damagePerSecond / Math.max(1, health);

/**
 * The damage that a player takes from mobs who attack together. The player kills them one at a time in the order that
 * hurts least, and each hits until it is dead.
 */
const calculatePullDamage = (opponents: readonly Opponent[], damagePerSecond: number): number => {
  let seconds = 0;
  let damage = 0;
  for (const opponent of opponents.toSorted((first, second) => measureThreat(second) - measureThreat(first))) {
    seconds += opponent.health / damagePerSecond;
    damage += opponent.damagePerSecond * seconds;
  }
  return damage;
};

export { LOOT_SECONDS, WALK_SPEED, calculatePullDamage, calculateTravelSeconds, findRemountSeconds };
export type { Opponent };
