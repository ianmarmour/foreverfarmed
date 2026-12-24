import { type LevelLookup, createLevelLookup, isEliteRank } from './level-lookup.ts';
import type { ClassicCreature } from './sources/classic.ts';

/** What a mob deals a second when nothing is known for its level. */
const USUAL_DAMAGE = { normal: 20, elite: 60 };
const MOST_LEVEL = 63;

/** Finds the damage a second that is typical for a level, for the new mobs that the 1.12 game knows nothing about. */
const createDamageGuess = (creatures: ReadonlyMap<number, ClassicCreature>): ((...words: Parameters<LevelLookup>) => number) => {
  const samples = [...creatures.values()].flatMap(({ damagePerSecond, level, rank }) => (damagePerSecond && level ? [{ level, isElite: isEliteRank(rank), value: damagePerSecond }] : []));
  const lookUp = createLevelLookup(samples);
  return (level, isElite) => lookUp(Math.min(MOST_LEVEL, Math.max(1, level)), isElite) ?? (isElite ? USUAL_DAMAGE.elite : USUAL_DAMAGE.normal);
};

export { createDamageGuess };
