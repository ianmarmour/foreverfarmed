// What the page says about a dungeon and its run.
import { type DungeonFarm, type DungeonSettings, GROUP_SIZE } from '../../domain/dungeon.ts';
import { INSTANCES_PER_HOUR } from '../../domain/farm.ts';
import type { LevelRange } from '../../schema/mob.ts';
import { formatCount } from '../text/numbers.ts';
import { formatDuration } from '../text/time.ts';

/** From this many recorded runs on, a dungeon's pace is that of the quicker quarter. */
const MANY_RUNS = 20;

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

/** What the gold on the board stands for. */
const describeBoard = (isBossRun: boolean, countsReals: boolean): string => [
  isBossRun
    ? 'A boss run by a group of five: the quickest way through the bosses, with only the packs in the way killed'
    : 'A full clear by a group of five: every mob, boss, chest and bit of ground loot',
  `, and every drop rolled with everyone on greed, so you get a fifth of it all. Up to ${INSTANCES_PER_HOUR} instances an hour.`,
  countsReals ? ' Undermine Reals included: the first run of the day.' : '',
].join('');

const describeDungeon = ({ dungeon: { levels }, groupSize, killCount }: DungeonFarm): string =>
  [`${groupSize}-player dungeon`, formatDungeonLevels(levels), `${formatCount(killCount)} kills`].filter((part) => part !== null).join(' · ');

/** Whose runs a dungeon's time comes from. */
const describePaceSource = ({ pace: { recordedRuns } }: DungeonFarm): string => {
  if (recordedRuns === 0) return 'recorded runs elsewhere';
  return `${formatCount(recordedRuns)} recorded run${recordedRuns === 1 ? '' : 's'}${recordedRuns >= MANY_RUNS ? ' (their quicker quarter)' : ''}`;
};

/** What a run spends its time on. */
const describeTime = ({ dungeon: { packCount }, time }: DungeonFarm, isBossRun: boolean): string => [
  `${formatDuration(time.fighting)} fighting`,
  `${formatDuration(time.walking)} walking${!isBossRun && packCount ? ` between packs (${formatCount(packCount)} of them)` : ''}`,
  `${formatDuration(time.looting)} looting and rolling`,
  `${formatDuration(time.drinking)} drinking`,
  ...(time.opening >= 1 ? [`and ${formatDuration(time.opening)} opening chests and picking up loot`] : []),
].join(', ');

/** How a dungeon's figures come about. */
const describeRun = (farm: DungeonFarm, { isBossRun, groupDamagePerSecond }: DungeonSettings): string => {
  const { groupSize } = farm;
  return [
    `${isBossRun ? 'A boss run' : 'A full clear'} by ${groupSize} players at ${formatCount((groupDamagePerSecond * groupSize) / GROUP_SIZE)} group DPS,`,
    `at the pace of ${describePaceSource(farm)}, waits and all: ${describeTime(farm, isBossRun)}.`,
    'Every drop is rolled with everyone on greed (common items go round robin, coin is split),',
    `so you get ${groupSize === GROUP_SIZE ? 'a fifth' : `a ${groupSize}th`} of all of it; bind-on-pickup items count at their vendor price.`,
    `Up to ${INSTANCES_PER_HOUR} instances an hour. Click a boss for its whole loot table.`,
  ].join(' ');
};

export { describeBoard, describeDungeon, describeRun, formatDungeonLevels, formatUnits };
