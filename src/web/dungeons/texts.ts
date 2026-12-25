// What the page says about a dungeon and its run.
import type { DungeonFarm } from '../../domain/dungeon.ts';
import type { LevelRange } from '../../schema/mob.ts';
import { formatCount } from '../text/numbers.ts';

/** A dungeon's levels, or null when nobody knows. */
const formatDungeonLevels = ({ low, high }: LevelRange): string | null => {
  if (high === 0) return null;
  return `level ${low === high ? low : `${low}–${high}`}`;
};

/** How many of something a run has, with more digits the fewer there are. */
const formatUnits = (units: number): string => {
  if (units >= 10) return formatCount(units);
  if (units >= 1) return units.toFixed(1);
  return units >= 0.01 ? units.toFixed(2) : '<0.01';
};

const describeDungeon = ({ dungeon: { levels }, groupSize, killCount }: DungeonFarm): string =>
  [`${groupSize}-player dungeon`, formatDungeonLevels(levels), `${formatCount(killCount)} kills`].filter((part) => part !== null).join(' · ');

export { describeDungeon, formatDungeonLevels, formatUnits };
