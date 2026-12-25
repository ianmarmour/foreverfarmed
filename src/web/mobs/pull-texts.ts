// What the page says about the fights that a mob takes.
import { calculatePullDamage } from '../../domain/combat.ts';
import type { Mob } from '../../schema/mob.ts';
import type { PullTable } from '../../schema/pull.ts';
import { formatCount } from '../text/numbers.ts';
import type { MobFarm } from './farms.ts';

/** The player's character. */
interface Character {
  readonly damagePerSecond: number;
  readonly health: number;
}

/** The mobs that come along with another. */
interface Followers {
  /** The IDs of the most common ones. */
  readonly mobIds: readonly number[];
  /** How many kinds of them there are. */
  readonly kindCount: number;
  readonly hasElites: boolean;
}

/** A pull this many times over a character's health says no more than that it is hopeless. */
const HOPELESS = 10;
/** Over this many times a character's health, kiting and healing no longer help. */
const NEEDS_HELP = 3;
const NAMED_FOLLOWERS = 3;

const describeCharacter = ({ damagePerSecond, health }: Character): string => `at ${formatCount(damagePerSecond)} DPS and ${formatCount(health)} health`;

const describeDamage = (damage: number, health: number): string =>
  damage > HOPELESS * health ? 'far more damage than you can take' : `about ${formatCount(damage)} damage`;

/** Warns of a mob in the open world that kills the character by itself. */
const describeOwnDamage = ({ mob, health, killLimit }: MobFarm, character: Character): string | null => {
  if (mob.placeKind !== 'world' || killLimit === 0) return null;
  const damage = calculatePullDamage([{ health, damagePerSecond: mob.damagePerSecond }], character.damagePerSecond);
  if (damage <= character.health) return null;
  const advice = damage > NEEDS_HELP * character.health ? 'Bring help' : 'Kite it or heal through it';
  return `Hits hard: ${describeDamage(damage, character.health)} before it's dead ${describeCharacter(character)}. ${advice}; that time isn't in the kills per hour.`;
};

/** Says how many of a mob's spawn points pull more than the character can take. */
const describeSkippedSpawns = ({ company: { spawnCount, skippedCount, worstDamage } }: MobFarm, character: Character): string | null => {
  if (skippedCount === 0) return null;
  const who = describeCharacter(character);
  const damage = `(${describeDamage(worstDamage, character.health)} before it's all dead)`;
  return skippedCount >= (spawnCount || 1)
    ? `Every spawn point pulls more than you can take at once ${who} ${damage}: split the pulls or bring help.`
    : `${formatCount(skippedCount)} of its ${formatCount(spawnCount)} spawn points pull more than you can take ${who} ${damage}, so they're skipped.`;
};

/** The mobs that come along with a mob, the most common first. */
const findFollowers = ({ id }: Mob, { pulls, fighters }: PullTable): Followers => {
  const counts = new Map<number, number>();
  for (const { spawnCount, joiners } of pulls.get(id)?.crowded ?? []) {
    for (const { mobId, count } of joiners) counts.set(mobId, (counts.get(mobId) ?? 0) + spawnCount * count);
  }
  const mobIds = [...counts].toSorted(([, first], [, second]) => second - first).map(([mobId]) => mobId);
  return {
    mobIds: mobIds.slice(0, NAMED_FOLLOWERS),
    kindCount: mobIds.length,
    hasElites: mobIds.some((mobId) => fighters.get(mobId)?.isElite),
  };
};

export { describeOwnDamage, describeSkippedSpawns, findFollowers };
export type { Character, Followers };
