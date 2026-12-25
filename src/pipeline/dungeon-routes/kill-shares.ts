// How often groups kill the mobs of a dungeon, from the corpses that players looted. All five players loot a boss, and only
// one loots another mob.
import { sumBy } from '../../domain/statistics.ts';
import type { Dungeon } from '../../schema/dungeon.ts';
import type { Counts } from '../dungeons/kill-records.ts';
import type { DungeonSpawns, RunSpawns } from '../dungeons/places/spawn-file.ts';

/** What the shares are worked out from. */
interface KillSources {
  readonly dungeons: Readonly<Record<string, Dungeon>>;
  readonly spawns: DungeonSpawns;
  /** The corpses that players looted of each mob. A mob without a record is missing. */
  readonly corpses: Counts;
}

/** What is known about how groups run a dungeon. */
interface KillShares {
  /** How many of each mob stand in it. */
  readonly standing: Counts;
  /** The corpses of its bosses that players looted: the average of the three with the most. */
  readonly bossCorpses: number;
  /** Finds the share of the mobs of a kind that a run kills, from 0 to 1. */
  readonly findShare: (mobId: number) => number;
}

/** What is known about one run of a map, such as a wing. */
interface RunCounts {
  readonly standing: Counts;
  readonly bossCorpses: number;
}

const PLAYERS = 5;
const TOP_BOSSES = 3;
/** A kind of mob with few records counts as if this many more were looted at the usual rate. */
const PRIOR_CORPSES = 5;

const countStanding = ({ mobs }: RunSpawns): Counts => {
  const counts = new Map<number, number>();
  for (const { mobId, count } of mobs) counts.set(mobId, (counts.get(mobId) ?? 0) + count);
  return counts;
};

const countBossCorpses = (bossIds: readonly number[], corpses: Counts): number => {
  const top = bossIds.map((bossId) => corpses.get(bossId) ?? 0).toSorted((first, second) => second - first).slice(0, TOP_BOSSES);
  return top.length > 0 ? sumBy(top, (count) => count) / top.length : 0;
};

const measureKillShares = (name: string, { dungeons, spawns, corpses }: KillSources): KillShares => {
  const countRun = (run: string, spawned: RunSpawns): RunCounts => ({ standing: countStanding(spawned), bossCorpses: countBossCorpses(dungeons[run]?.bossIds ?? [], corpses) });
  const mapId = spawns.runs[name]?.mapId;
  const onMap = new Map(Object.entries(spawns.runs).filter(([, run]) => run.mapId === mapId).map(([run, spawned]) => [run, countRun(run, spawned)]));
  const { standing, bossCorpses } = onMap.get(name) ?? { standing: new Map<number, number>(), bossCorpses: 0 };
  /** The corpses that players would have looted if every run on the map killed all mobs of a kind. */
  const countAll = (mobId: number): number => sumBy(onMap.values(), (run) => (run.standing.get(mobId) ?? 0) * run.bossCorpses) / PLAYERS;
  const bossIds = new Set(dungeons[name]?.bossIds);
  const recorded = [...standing.keys()].filter((mobId) => !bossIds.has(mobId) && corpses.has(mobId));
  const usualShare =
    recorded.length > 0
      ? Math.min(1, sumBy(recorded, (mobId) => corpses.get(mobId) ?? 0) / Math.max(1, sumBy(recorded, countAll)))
      : Math.min(1, PLAYERS / (spawns.trashFactor || PLAYERS));
  const findShare = (mobId: number): number => {
    const [looted, all] = [corpses.get(mobId), countAll(mobId)];
    if (looted === undefined || all === 0) return usualShare || 1;
    return Math.min(1, (looted + PRIOR_CORPSES * usualShare) / (all + PRIOR_CORPSES));
  };
  return { standing, bossCorpses, findShare };
};

export { PLAYERS, measureKillShares };
export type { KillShares, KillSources };
