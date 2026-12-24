// The levels of a dungeon's mobs.
import type { LevelRange } from '../../schema/mob.ts';
import type { CountedMob } from './draft.ts';

/** This share of the kills at either end doesn't count, such as a critter of level 1 or a summoned mob of level 63. */
const OUTLIERS = 0.1;

/** The levels that most kills of a run are in. */
const measureLevels = (mobs: readonly CountedMob[]): LevelRange => {
  const kills = mobs
    .filter(({ mob }) => mob.levels.high > 0)
    .flatMap(({ mob: { levels }, count }) => Array.from({ length: Math.max(1, Math.round(count)) }, () => ({ low: levels.low || levels.high, high: levels.high })));
  const lows = kills.map(({ low }) => low).toSorted((first, second) => first - second);
  const highs = kills.map(({ high }) => high).toSorted((first, second) => first - second);
  return { low: lows[Math.floor(kills.length * OUTLIERS)] ?? 0, high: highs[Math.min(kills.length - 1, Math.floor(kills.length * (1 - OUTLIERS)))] ?? 0 };
};

export { measureLevels };
