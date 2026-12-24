// Tells a dungeon's bosses from its other mobs, and how often a run has them.
import { findMedian, sumBy } from '../../domain/statistics.ts';
import type { MobCount } from '../../schema/dungeon.ts';
import type { Mob } from '../../schema/mob.ts';
import { roundTo } from '../round.ts';
import { type Counts, EVERY_RUN, type KillRecords, findUsualCount, getCount, isCovered, isWellRecorded } from './kill-records.ts';

/** What the bosses of a dungeon are worked out from. */
interface BossSources {
  readonly mobs: ReadonlyMap<number, Mob>;
  readonly records: KillRecords;
  /** How many of each mob stand in a dungeon at once. */
  readonly standing: Counts;
  /** The mobs that attack nobody or only one faction, such as a prisoner. */
  readonly calmIds: ReadonlySet<number>;
}

/** The mobs of a dungeon with the bosses among them. */
interface SettledMobs {
  readonly mobs: readonly MobCount[];
  readonly bossIds: readonly number[];
  /**
   * How many times less fully Forever Drop Tables records the other mobs than the bosses, or null when too few kills were
   * recorded.
   */
  readonly killFactor: number | null;
}

/** How often runs kill a mob next to the regular bosses. */
interface KillRates {
  /** The recorded kills of a typical boss. */
  readonly usualKills: number;
  readonly getRate: (mobId: number) => number;
}

/** The bosses of a dungeon need this many recorded kills. */
const MIN_KILLS = 5;
/** A mob that dies more often than this in a run isn't a boss. */
const MAX_BOSS_KILLS = 2;
/** A mob that attacks nobody is a boss when this share of the runs kills it. */
const CALM_BOSS_RATE = 0.5;

const isRare = (mob: Mob | undefined): boolean => mob?.rank === 'rare' || mob?.rank === 'rareElite';

/** Whether a run has at most one of an elite. An estimated rank says nothing. */
const isOneOff = ({ mobId, count }: MobCount, { mobs, standing }: BossSources): boolean => {
  const mob = mobs.get(mobId);
  if (!mob || mob.isEstimated || mob.levels.high === 0 || mob.rank === 'normal') return false;
  return count <= 1 && getCount(standing, mobId) <= 1;
};

/** Takes Wowhead's corpses for a mob when it knows the regular bosses well, and otherwise the kills in Forever Drop Tables. */
const measureRates = (regularIds: readonly number[], { kills, corpses }: KillRecords): KillRates => {
  const usualKills = findUsualCount(kills, regularIds);
  const usualCorpses = isCovered(corpses, regularIds) ? findUsualCount(corpses, regularIds) : 0;
  const getRate = (mobId: number): number =>
    usualCorpses > 0 && getCount(corpses, mobId) > 0 ? getCount(corpses, mobId) / usualCorpses : getCount(kills, mobId) / usualKills;
  return { usualKills, getRate };
};

/** The mobs of a dungeon that stand there and aren't bosses. */
const listTrash = (mobs: readonly MobCount[], bossIds: ReadonlySet<number>, standing: Counts): readonly MobCount[] =>
  mobs.filter(({ mobId }) => !bossIds.has(mobId) && getCount(standing, mobId) > 0);

const measureKillFactor = (trash: readonly MobCount[], kills: Counts, usualKills: number): number | null => {
  const recordedRuns = sumBy(trash, ({ mobId }) => getCount(kills, mobId)) / usualKills;
  return usualKills >= MIN_KILLS && recordedRuns > 0 ? sumBy(trash, ({ count }) => count) / recordedRuns : null;
};

/**
 * Finds the bosses, which are AllTheThings' fights, rares, and elites that a dungeon has one of. One that stands there dies in
 * every run. A rare, or one that a script brings, is there as often as players killed it: Jarien, whom a quest summons, next
 * to never, and Balnazzar never, because his corpse is Dathrohan's.
 */
const settleBosses = (counts: readonly MobCount[], guideIds: ReadonlySet<number>, sources: BossSources): SettledMobs => {
  const { mobs, records, standing, calmIds } = sources;
  const isScripted = (mobId: number): boolean => getCount(standing, mobId) === 0;
  const isRegular = (counted: MobCount): boolean =>
    !isRare(mobs.get(counted.mobId)) && getCount(standing, counted.mobId) === 1 && (guideIds.has(counted.mobId) || isOneOff(counted, sources));
  const { usualKills, getRate } = measureRates(counts.filter(isRegular).map(({ mobId }) => mobId), records);
  const isKnown = usualKills >= MIN_KILLS;

  const diesLikeBoss = (mobId: number): boolean => getRate(mobId) <= MAX_BOSS_KILLS && (!calmIds.has(mobId) || getRate(mobId) >= CALM_BOSS_RATE);
  const isBoss = (counted: MobCount): boolean =>
    guideIds.has(counted.mobId) || isRare(mobs.get(counted.mobId)) || (isOneOff(counted, sources) && (!isKnown || diesLikeBoss(counted.mobId)));
  const bossIds = new Set(counts.filter(isBoss).map(({ mobId }) => mobId));

  const adjustCount = ({ mobId, count }: MobCount): number => {
    const rate = getRate(mobId);
    if (!bossIds.has(mobId)) return isScripted(mobId) ? roundTo(Math.max(count, rate), 2) : count;
    if (!isRare(mobs.get(mobId)) && !isScripted(mobId)) return count;
    return rate >= EVERY_RUN ? Math.min(1, count) : roundTo(Math.min(count, rate), 2);
  };
  const isKilled = (counted: MobCount): boolean => guideIds.has(counted.mobId) || !isOneOff(counted, sources) || getRate(counted.mobId) > 0;
  const settled = isKnown
    ? counts
        .filter(isKilled)
        .map((counted) => ({ mobId: counted.mobId, count: adjustCount(counted) }))
        .filter(({ count }) => count > 0)
    : counts;
  return {
    mobs: settled,
    bossIds: settled.map(({ mobId }) => mobId).filter((mobId) => bossIds.has(mobId)),
    killFactor: measureKillFactor(listTrash(settled, bossIds, standing), records.kills, usualKills),
  };
};

/** The `killFactor` of the corpses on Wowhead, over the mobs that it knows well, or null when it knows too few. */
const measureCorpseFactor = (settled: SettledMobs, { records: { corpses }, standing }: BossSources): number | null => {
  const bossIds = new Set(settled.bossIds);
  const known = settled.mobs.filter(({ mobId }) => isWellRecorded(corpses, mobId));
  const usual = findMedian(known.filter(({ mobId, count }) => bossIds.has(mobId) && count >= EVERY_RUN).map(({ mobId }) => getCount(corpses, mobId)));
  const trash = listTrash(known, bossIds, standing);
  if (!usual || trash.length < 5) return null;
  return sumBy(trash, ({ count }) => count) / sumBy(trash, ({ mobId }) => getCount(corpses, mobId) / usual);
};

export { isRare, measureCorpseFactor, settleBosses };
export type { BossSources, SettledMobs };
