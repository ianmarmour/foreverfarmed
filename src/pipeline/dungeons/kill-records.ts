// How often players killed each mob, from two databases. Neither counts every kill, but both tell which mobs die more often
// than others.
import { findMedian } from '../../domain/statistics.ts';

/** A number for each mob, by mob ID. */
type Counts = ReadonlyMap<number, number>;

interface KillRecords {
  /** The kills in Forever Drop Tables. */
  readonly kills: Counts;
  /** The corpses that players looted, on Wowhead. All five players loot a boss, and only one loots another mob. */
  readonly corpses: Counts;
}

/** Wowhead has read enough of a mob from this many corpses on. */
const MIN_CORPSES = 100;
/** Something that happens in this share of the runs counts as every run. The rest is chance. */
const EVERY_RUN = 0.75;

const getCount = (counts: Counts, mobId: number): number => counts.get(mobId) ?? 0;

const isWellRecorded = (corpses: Counts, mobId: number): boolean => getCount(corpses, mobId) >= MIN_CORPSES;

/** Whether Wowhead knows most of these mobs well. */
const isCovered = (corpses: Counts, mobIds: readonly number[]): boolean =>
  mobIds.filter((mobId) => isWellRecorded(corpses, mobId)).length >= Math.max(3, mobIds.length * 0.7);

/** The typical count of the mobs that have one, or 0 when none has. */
const findUsualCount = (counts: Counts, mobIds: readonly number[]): number =>
  findMedian(mobIds.map((mobId) => getCount(counts, mobId)).filter((count) => count > 0)) ?? 0;

export { EVERY_RUN, findUsualCount, getCount, isCovered, isWellRecorded };
export type { Counts, KillRecords };
