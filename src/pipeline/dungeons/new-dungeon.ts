// The dungeons that WoW Forever added. The 1.12 game has nothing about them, so how many of each mob a run has comes from the
// kills that players recorded. Every run kills each boss once, so a mob's kills over a boss's kills are how many a run has.
import type { Dungeon } from '../../schema/dungeon.ts';
import type { Item } from '../../schema/item.ts';
import type { Mob } from '../../schema/mob.ts';
import { roundTo } from '../round.ts';
import type { DungeonGuide } from '../sources/dungeon-guide.ts';
import type { RecordedLoot, WowheadRecord } from '../sources/wowhead.ts';
import { isRare } from './bosses.ts';
import { EVERY_RUN, type KillRecords, findUsualCount, getCount, isCovered } from './kill-records.ts';
import { measureLevels } from './levels.ts';

/** How many times less fully each database records the other mobs than the bosses. The dungeons of the 1.12 game tell. */
interface TrashFactors {
  readonly kills: number;
  readonly corpses: number;
}

interface NewDungeonSources {
  readonly records: KillRecords;
  readonly factors: TrashFactors;
  readonly recordedNpcs: ReadonlyMap<number, WowheadRecord>;
  readonly items: ReadonlyMap<number, Item>;
}

/** A new dungeon by name, with its mobs. */
interface NewDungeon {
  readonly name: string;
  readonly mobs: readonly Mob[];
  readonly dungeon: Dungeon;
  /** Every boss, also one that no run was recorded for. It is null when too little is known to tell the bosses. */
  readonly bossIds: ReadonlySet<number> | null;
}

/** A boss drops a piece of gear on at least this share of its corpses. */
const GEAR_SHARE = 0.25;
const MIN_GEAR_CORPSES = 200;
const MIN_BOSSES = 3;
const GEAR: ReadonlySet<string> = new Set(['armor', 'weapon']);

/** Whether a mob drops gear as a boss does. AllTheThings doesn't list every boss, such as Bossman Toof. */
const dropsGear = (loot: RecordedLoot | null | undefined, items: ReadonlyMap<number, Item>): boolean =>
  !!loot && loot.total >= MIN_GEAR_CORPSES && [...loot.drops].some(([itemId, { seen }]) => seen / loot.total >= GEAR_SHARE && GEAR.has(items.get(itemId)?.category ?? ''));

const EMPTY_DUNGEON = { objects: [], packCount: null, walkYards: null, groupSize: null, realBossIds: [], isCountedFromKills: true } as const;

/** A dungeon that too little is known about to count its mobs. */
const createUncounted = (name: string, mobs: readonly Mob[]): NewDungeon => {
  const counted = mobs.map((mob) => ({ mob, count: Math.max(1, mob.spawnCount) }));
  const dungeon = { ...EMPTY_DUNGEON, levels: measureLevels(counted), mobs: counted.map(({ mob, count }) => ({ mobId: mob.id, count })), bossIds: [] };
  return { name, mobs, dungeon, bossIds: null };
};

/** Works out a new dungeon. A rare is a boss that only some runs have, and the other bosses are there every run. */
const createNewDungeon = (name: string, mobs: readonly Mob[], guide: DungeonGuide, { records, factors, recordedNpcs, items }: NewDungeonSources): NewDungeon => {
  const rareIds = new Set(mobs.filter(isRare).map(({ id }) => id));
  const regularIds = mobs.map(({ id }) => id).filter((id) => guide.bossIds.includes(id) || (!rareIds.has(id) && dropsGear(recordedNpcs.get(id)?.loot, items)));
  const source = factors.corpses > 0 && isCovered(records.corpses, regularIds) ? 'corpses' : 'kills';
  const usual = findUsualCount(records[source], regularIds);
  if (guide.level === 0 || regularIds.length < MIN_BOSSES || usual === 0) return createUncounted(name, mobs);

  const bossIds = new Set([...regularIds, ...rareIds]);
  const countRun = (mobId: number): number => {
    const rate = getCount(records[source], mobId) / usual;
    if (!bossIds.has(mobId)) return rate * factors[source];
    return rate >= EVERY_RUN || (rate > 0 && !rareIds.has(mobId)) ? 1 : rate;
  };
  const counts = mobs.map(({ id }) => ({ mobId: id, count: roundTo(countRun(id), 2) })).filter(({ count }) => count > 0);
  const levels = { low: guide.level, high: guide.level };
  return { name, mobs, bossIds, dungeon: { ...EMPTY_DUNGEON, levels, mobs: counts, bossIds: counts.map(({ mobId }) => mobId).filter((mobId) => bossIds.has(mobId)) } };
};

export { createNewDungeon };
export type { NewDungeon, TrashFactors };
