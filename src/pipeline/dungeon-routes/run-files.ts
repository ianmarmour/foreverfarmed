// What the usual run of every dungeon kills, `dungeon-runs.json`, and everything that it gives, `dungeon-pools.json`.
import { findMedian } from '../../domain/statistics.ts';
import type { Dungeon, DungeonDrop, DungeonLoot, DungeonRun, MobCount } from '../../schema/dungeon.ts';
import type { Drop, LootPool } from '../../schema/mob.ts';
import { EVERY_RUN } from '../dungeons/kill-records.ts';
import { roundTo } from '../round.ts';
import { type KillSources, PLAYERS } from './kill-shares.ts';

/** The units of an item that all mobs of one kind give together. */
interface Units {
  readonly fullClear: number;
  readonly bossRun: number;
}

/** Units are kept with this many digits. */
const DIGITS = 4;

/** Estimates a run of a dungeon without a map: each boss dies as often as groups kill it next to the other bosses. */
const estimateRun = ({ mobs, bossIds, objects }: Dungeon, { spawns: { trashFactor }, corpses }: Omit<KillSources, 'dungeons'>): DungeonRun => {
  const usual = findMedian(bossIds.map((bossId) => corpses.get(bossId) ?? 0).filter((count) => count > 0));
  const trashShare = Math.min(1, PLAYERS / (trashFactor || PLAYERS));
  const findBossShare = (bossId: number): number => {
    const looted = corpses.get(bossId);
    const share = looted && usual ? looted / usual : 1;
    return share >= EVERY_RUN ? 1 : share;
  };
  const findShare = ({ mobId, count }: MobCount): number => {
    if (!bossIds.includes(mobId)) return trashShare;
    return count < 1 ? 1 : findBossShare(mobId);
  };
  return {
    mobs: mobs.map((mob) => ({ mobId: mob.mobId, count: roundTo(mob.count * findShare(mob), 2) })),
    objectCounts: objects.map(({ count }) => count),
    walkYards: null,
    map: null,
  };
};

const createCounts = (mobs: readonly MobCount[]): ReadonlyMap<number, number> => new Map(mobs.map(({ mobId, count }) => [mobId, count]));

/** Combines the loot tables of a dungeon's bosses, and those of its other mobs. */
const combineLoot = ({ mobs, bossIds }: Dungeon, run: DungeonRun, pools: ReadonlyMap<number, LootPool>): DungeonLoot => {
  const [all, killed] = [createCounts(mobs), createCounts(run.mobs)];
  const mobIds = [...new Set([...all.keys(), ...killed.keys()])];
  const combine = (ofBosses: boolean, pickDrops: (pool: LootPool) => readonly Drop[]): readonly DungeonDrop[] => {
    const units = new Map<number, Units>();
    for (const mobId of mobIds.filter((id) => bossIds.includes(id) === ofBosses)) {
      const pool = pools.get(mobId);
      for (const drop of pool ? pickDrops(pool) : []) {
        if (drop.isQuestOnly || drop.units === 0) continue;
        const { fullClear, bossRun } = units.get(drop.itemId) ?? { fullClear: 0, bossRun: 0 };
        units.set(drop.itemId, { fullClear: fullClear + drop.units * (all.get(mobId) ?? 0), bossRun: bossRun + drop.units * (killed.get(mobId) ?? 0) });
      }
    }
    const shorten = (value: number): number => Number(value.toPrecision(DIGITS));
    return [...units].map(([itemId, { fullClear, bossRun }]) => ({ itemId, unitsPerFullClear: shorten(fullClear), unitsPerBossRun: shorten(bossRun) }));
  };
  const [pickLoot, pickSkins] = [({ drops }: LootPool): readonly Drop[] => drops, ({ skins }: LootPool): readonly Drop[] => skins];
  return { boss: combine(true, pickLoot), trash: combine(false, pickLoot), skins: { boss: combine(true, pickSkins), trash: combine(false, pickSkins) } };
};

export { combineLoot, estimateRun };
