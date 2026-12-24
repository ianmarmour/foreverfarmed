// Gives the mobs' own rows what the dungeons say about them, so that a mob's details, the Grinding tab, and the Dungeons tab
// agree: how many a run has, and a typical level and health for a mob that nobody has recorded them for.
import type { Dungeon } from '../../schema/dungeon.ts';
import type { Mob, MobRank } from '../../schema/mob.ts';
import { roundTo } from '../round.ts';
import type { WowheadRecord } from '../sources/wowhead.ts';
import type { FindHealth } from './health.ts';
import type { NewDungeon } from './new-dungeon.ts';

/** The bosses of a raid that WoW Forever added. */
interface NewRaid {
  readonly name: string;
  readonly bossIds: readonly number[];
}

interface FactSources {
  readonly dungeons: readonly Dungeon[];
  readonly newDungeons: readonly NewDungeon[];
  readonly newRaids: readonly NewRaid[];
  readonly recordedNpcs: ReadonlyMap<number, WowheadRecord>;
  readonly findHealth: FindHealth;
}

/** What a mob that is missing something is taken to be. */
interface Estimate {
  readonly level: number;
  readonly isBoss: boolean;
  readonly rank: MobRank;
}

const RAID_LEVEL = 63;

/** Fills in what nobody recorded. A mob is an elite in there, unless Wowhead lists it as a normal one. */
const fillIn = (mob: Mob, { level, isBoss, rank }: Estimate, { recordedNpcs, findHealth }: FactSources): Mob => {
  const isEstimated = mob.levels.high === 0 || mob.isEstimated;
  const isNormal = recordedNpcs.get(mob.id)?.rank === 0 && !isBoss;
  // Dungeons say nothing about the health of a raid boss.
  const typicalHealth = rank === 'boss' ? 0 : (isNormal && findHealth(level, 'normal')) || findHealth(level, isBoss ? 'boss' : 'elite');
  return {
    ...mob,
    isEstimated,
    levels: isEstimated ? { low: level, high: level } : mob.levels,
    rank: mob.rank === 'normal' && !isNormal ? rank : mob.rank,
    health: mob.health ?? (typicalHealth || null),
    spawnsUp: mob.spawnsUp || (isBoss ? 1 : 0),
  };
};

/** How many of each mob the runs of all dungeons have. */
const countRunMobs = (dungeons: readonly Dungeon[]): ReadonlyMap<number, number> => {
  const counts = new Map<number, number>();
  for (const { mobId, count } of dungeons.flatMap(({ mobs }) => mobs)) counts.set(mobId, (counts.get(mobId) ?? 0) + count);
  return counts;
};

/** The highest level of the first dungeon that each mob is in. */
const listDungeonLevels = (dungeons: readonly Dungeon[]): ReadonlyMap<number, number> =>
  new Map(dungeons.toReversed().flatMap(({ levels, mobs }) => mobs.map(({ mobId }) => [mobId, levels.high] as const)));

const updateMobs = (mobs: readonly Mob[], sources: FactSources): readonly Mob[] => {
  const { dungeons, newDungeons, newRaids } = sources;
  const bossIds = new Set(dungeons.flatMap((dungeon) => dungeon.bossIds));
  const runCounts = countRunMobs(dungeons);
  const dungeonLevels = listDungeonLevels(dungeons);
  const newMobs = new Map(
    newDungeons.flatMap(({ mobs: inside, dungeon, bossIds: known }) =>
      known ? inside.map(({ id }): [number, Estimate] => [id, { level: dungeon.levels.high, isBoss: known.has(id), rank: 'elite' }]) : [],
    ),
  );

  const updateMob = (mob: Mob): Mob => {
    const estimate = newMobs.get(mob.id);
    const known = estimate ? fillIn(mob, estimate, sources) : mob;
    const runCount = runCounts.get(mob.id);
    const isCounted = runCount !== undefined && (bossIds.has(mob.id) || known.spawnsUp === 0 || known.isEstimated);
    const counted = isCounted ? { ...known, spawnsUp: roundTo(runCount, 2) } : known;
    const level = dungeonLevels.get(mob.id);
    const leveled = level !== undefined && counted.levels.high === 0 ? fillIn(counted, { level, isBoss: bossIds.has(mob.id), rank: 'elite' }, sources) : counted;
    const isRaidBoss = newRaids.some((raid) => raid.name === mob.place && raid.bossIds.includes(mob.id));
    return isRaidBoss ? fillIn(leveled, { level: RAID_LEVEL, isBoss: true, rank: 'boss' }, sources) : leveled;
  };
  return mobs.map(updateMob);
};

export { updateMobs };
export type { NewRaid };
