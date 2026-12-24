// Fills in what nobody knows about a mob with what is typical for its level.
import { findMedian } from '../domain/statistics.ts';

/** Something known about one mob, such as its health. */
interface LevelSample {
  readonly level: number;
  readonly isElite: boolean;
  readonly value: number;
}

/** Finds what is typical for a level, or null when too little is known. */
type LevelLookup = (level: number, isElite: boolean) => number | null;

/** The mobs that a level needs to have something typical. */
const ENOUGH_SAMPLES = 5;

const createKey = (level: number, isElite: boolean): string => `${level}/${isElite}`;

/** The lookup gives the middle value of a level's mobs. It takes the closest lower level when there are too few. */
const createLevelLookup = (samples: readonly LevelSample[]): LevelLookup => {
  const groups = [...Map.groupBy(samples, ({ level, isElite }) => createKey(level, isElite))].filter(([, group]) => group.length >= ENOUGH_SAMPLES);
  const typical = new Map(groups.map(([key, group]) => [key, findMedian(group.map(({ value }) => value))]));
  const lookUp: LevelLookup = (level, isElite) => (level < 1 ? null : (typical.get(createKey(level, isElite)) ?? lookUp(level - 1, isElite)));
  return lookUp;
};

/** Whether the game's number for a rank is an elite, a rare elite, or a boss. */
const isEliteRank = (rank: number): boolean => rank >= 1 && rank <= 3;

export { createLevelLookup, isEliteRank };
export type { LevelLookup, LevelSample };
