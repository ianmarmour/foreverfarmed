// What a dungeon run earns each player of a group that rolls greed on every drop.
import type { Dungeon, DungeonDrop, DungeonLoot, DungeonRun, ItemUnits, LootableObject, MobCount, RealExchange, RecordedTime } from '../schema/dungeon.ts';
import type { DropChance } from '../schema/market.ts';
import type { LootPool } from '../schema/mob.ts';
import { type Farm, HOUR, INSTANCES_PER_HOUR } from './farm.ts';
import { KILLS, isCounted } from './loot.ts';
import { type PriceBook, findUnitPrice } from './price.ts';
import { addTo, findMedian, sumBy } from './statistics.ts';

/** Everything known about the dungeons, by dungeon name. */
interface DungeonCatalog {
  readonly dungeons: Readonly<Record<string, Dungeon>>;
  readonly bossRuns: Readonly<Record<string, DungeonRun>>;
  readonly loot: Readonly<Record<string, DungeonLoot>>;
  readonly recordedTimes: readonly RecordedTime[];
  readonly reals: RealExchange | null;
}

/** The group that runs dungeons, and what it stops for. */
interface DungeonSettings {
  /** The damage a second of five players together. */
  readonly groupDamagePerSecond: number;
  /** Whether the group only kills the bosses and what is in the way. */
  readonly isBossRun: boolean;
  readonly opensChests: boolean;
  readonly gathersHerbs: boolean;
  readonly gathersOre: boolean;
  /** Whether it is the first run of the day, when bosses give Undermine Reals. */
  readonly countsReals: boolean;
  readonly includesSkinning: boolean;
  /** Drops with a lower chance than this percentage don't count. */
  readonly minimumChance: number;
}

/** Everything that a run is worked out from. */
interface DungeonContext {
  readonly catalog: DungeonCatalog;
  readonly settings: DungeonSettings;
  readonly book: PriceBook;
  /** The farm of every mob, by mob ID. */
  readonly farms: ReadonlyMap<number, Farm>;
  /** Every mob's full loot table, by mob ID. Only a minimum chance needs them. */
  readonly pools: ReadonlyMap<number, LootPool> | null;
}

/** What a run spends its seconds on. */
interface RunTime {
  readonly fighting: number;
  readonly walking: number;
  /** Looting corpses and rolling for drops. */
  readonly looting: number;
  readonly drinking: number;
  /** Opening chests, picking up ground loot, and gathering. */
  readonly opening: number;
}

/** What a run earns the whole group, in copper, by where it comes from. */
interface RunGold {
  /** The bosses' items. */
  readonly bosses: number;
  /** The other mobs' items. */
  readonly trash: number;
  /** Every mob's coin. */
  readonly coin: number;
  readonly chests: number;
  readonly groundLoot: number;
  readonly gathering: number;
  readonly reals: number;
}

/** A boss of a run. */
interface BossValue extends MobCount {
  /** Copper that a kill earns the whole group. */
  readonly copperPerKill: number;
  readonly bestDrop: DropChance | null;
}

/** Something in a run that can be opened or gathered. */
interface ObjectValue extends Pick<LootableObject, 'name' | 'kind' | 'count'> {
  readonly copperEach: number;
}

/** How a run's time compares with the parts it is made of. */
interface RunPace {
  /** How many times longer groups take than fighting, walking, looting, drinking, and opening alone. */
  readonly factor: number;
  /** The recorded runs that the factor comes from, or 0 when it is the median of the other dungeons. */
  readonly recordedRuns: number;
}

/** Units of each item that a run gives, by item ID. */
interface RunDrops {
  readonly boss: ReadonlyMap<number, number>;
  readonly trash: ReadonlyMap<number, number>;
}

/** What a run of one dungeon takes and earns. */
interface DungeonFarm {
  readonly name: string;
  readonly dungeon: Dungeon;
  readonly mobs: readonly MobCount[];
  readonly killCount: number;
  readonly groupSize: number;
  readonly time: RunTime;
  readonly pace: RunPace;
  readonly secondsPerRun: number;
  readonly runsPerHour: number;
  readonly gold: RunGold;
  /** Copper that a run earns the whole group. */
  readonly copperPerRun: number;
  /** Copper that an hour earns one player. */
  readonly copperPerHour: number;
  /** The bosses, best first. */
  readonly bosses: readonly BossValue[];
  /** The objects on the way, best first. */
  readonly objects: readonly ObjectValue[];
  readonly drops: RunDrops;
  /** The IDs of the items that earn the most. */
  readonly topItems: readonly number[];
}

/** The part of a run that one kill makes up. */
interface KillShare {
  /** Seconds to fight, drink, loot, and roll. */
  readonly seconds: number;
  /** Copper for the whole group. */
  readonly copper: number;
}

/** The parts of a run that its time is worked out from. */
interface RunWork {
  readonly fightSeconds: number;
  readonly walkYards: number;
  readonly killCount: number;
  /** Drops that players roll for. */
  readonly rollCount: number;
  readonly openCount: number;
}

const GROUP_SIZE = 5;
/** About three damage dealers at 350 and a tank. */
const DEFAULT_GROUP_DAMAGE = 1200;
/** Yards a second. Nobody rides inside. */
const WALK_SPEED = 7;
/** How much longer the way through the packs is than the straight lines between them. */
const DETOUR = 1.3;
/** Yards between packs, where a dungeon's places aren't known. */
const PACK_GAP = 25;
const MOBS_PER_PACK = 3;
const CORPSE_SECONDS = 1;
const ROLL_SECONDS = 2;
/** Seconds that the healer and the casters drink for each second of fighting. */
const DRINK_SHARE = 0.25;
const OPEN_SECONDS = 3;
const TOP_ITEMS = 3;

const isGathered = ({ kind }: Pick<LootableObject, 'kind'>): boolean => kind === 'herb' || kind === 'ore';

/** Poor and common drops go around the group. The others are rolled for. */
const isRolled = ({ items }: PriceBook, itemId: number): boolean => {
  const quality = items.get(itemId)?.quality ?? 'common';
  return quality !== 'poor' && quality !== 'common';
};

const valueUnits = (book: PriceBook, loot: readonly ItemUnits[]): number => sumBy(loot, ({ itemId, units }) => units * findUnitPrice(book, itemId));

/** Yards on foot. A full clear walks at least as far as a boss run. */
const findWalkYards = (dungeon: Dungeon, killCount: number, run: DungeonRun | undefined, bossRun: DungeonRun | undefined): number => {
  if (run && run.walkYards !== null) return run.walkYards;
  const packCount = dungeon.packCount ?? Math.ceil(killCount / MOBS_PER_PACK);
  const throughPacks = dungeon.walkYards ? dungeon.walkYards * DETOUR : Math.max(1, packCount - 1) * PACK_GAP;
  return Math.max(bossRun?.walkYards ?? 0, throughPacks);
};

const estimateTime = ({ fightSeconds, walkYards, killCount, rollCount, openCount }: RunWork, factor: number): RunTime => ({
  fighting: fightSeconds * factor,
  walking: (walkYards / WALK_SPEED) * factor,
  looting: (killCount * CORPSE_SECONDS + rollCount * ROLL_SECONDS) * factor,
  drinking: fightSeconds * DRINK_SHARE * factor,
  opening: openCount * OPEN_SECONDS * factor,
});

const totalTime = ({ fighting, walking, looting, drinking, opening }: RunTime): number => fighting + walking + looting + drinking + opening;

/** Seconds that a boss run would take without waiting, marking, talking, or dying. */
const estimateIdealSeconds = (name: string, { catalog, book, farms }: DungeonContext): number => {
  const dungeon = catalog.dungeons[name];
  if (!dungeon) return 0;
  const run = catalog.bossRuns[name];
  const loot = catalog.loot[name];
  const mobs = run?.mobs ?? dungeon.mobs;
  const killCount = sumBy(mobs, ({ count }) => count);
  const groupDamage = (DEFAULT_GROUP_DAMAGE * (dungeon.groupSize ?? GROUP_SIZE)) / GROUP_SIZE;
  const rolled = [...(loot?.boss ?? []), ...(loot?.trash ?? [])].filter(({ itemId }) => isRolled(book, itemId));
  const work = {
    fightSeconds: sumBy(mobs, ({ mobId, count }) => count * (farms.get(mobId)?.health ?? 0)) / groupDamage,
    walkYards: findWalkYards(dungeon, killCount, run, run),
    killCount,
    rollCount: sumBy(rolled, ({ unitsPerBossRun }) => unitsPerBossRun),
    openCount: dungeon.objects.reduce((total, object, index) => (isGathered(object) ? total : total + (run?.objectCounts[index] ?? object.count)), 0),
  };
  return totalTime(estimateTime(work, 1));
};

/** The pace of every dungeon with recorded runs, and the median pace for the others. */
const findPaces = (context: DungeonContext): ((name: string) => RunPace) => {
  const known = new Map(context.catalog.recordedTimes.flatMap(({ minutes, runs, dungeons }) => {
    const seconds = sumBy(dungeons, (name) => estimateIdealSeconds(name, context));
    return seconds > 0 ? dungeons.map((name): [string, RunPace] => [name, { factor: (minutes * 60) / seconds, recordedRuns: runs }]) : [];
  }));
  const usual = { factor: findMedian([...known.values()].map(({ factor }) => factor)) ?? 1, recordedRuns: 0 };
  return (name) => known.get(name) ?? usual;
};

/** What a run drops when only likely drops count, from the full loot table of every mob. */
const listLikelyDrops = (dungeon: Dungeon, mobs: readonly MobCount[], pools: ReadonlyMap<number, LootPool>, settings: DungeonSettings): RunDrops => {
  const drops = { boss: new Map<number, number>(), trash: new Map<number, number>() };
  const bossIds = new Set(dungeon.bossIds);
  for (const { mobId, count } of mobs) {
    const pool = pools.get(mobId);
    const tables = pool ? [...pool.drops, ...(settings.includesSkinning ? pool.skins : [])] : [];
    for (const drop of tables.filter((entry) => isCounted(entry, settings.minimumChance))) {
      addTo(bossIds.has(mobId) ? drops.boss : drops.trash, drop.itemId, drop.units * count);
    }
  }
  return drops;
};

/** Everything that a run drops. */
const listDrops = (name: string, dungeon: Dungeon, mobs: readonly MobCount[], { catalog, settings, pools }: DungeonContext): RunDrops => {
  if (settings.minimumChance > 0 && pools) return listLikelyDrops(dungeon, mobs, pools, settings);
  const loot = catalog.loot[name];
  const addUp = (drops: readonly DungeonDrop[] = [], skins: readonly DungeonDrop[] = []): ReadonlyMap<number, number> => {
    const units = new Map<number, number>();
    for (const drop of settings.includesSkinning ? [...drops, ...skins] : drops) {
      addTo(units, drop.itemId, settings.isBossRun ? drop.unitsPerBossRun : drop.unitsPerFullClear);
    }
    return units;
  };
  return { boss: addUp(loot?.boss, loot?.skins.boss), trash: addUp(loot?.trash, loot?.skins.trash) };
};

/** The likely drop that earns the most a kill. */
const findBestDrop = ({ mob }: Farm, { book, settings }: DungeonContext): DropChance | null => {
  const worth = mob.topDrops
    .filter((drop) => !drop.isQuestOnly && drop.chance >= settings.minimumChance)
    .map((drop) => ({ itemId: drop.itemId, chance: drop.chance, copper: drop.units * findUnitPrice(book, drop.itemId) }))
    .filter(({ copper }) => copper > 0);
  const best = worth.toSorted((first, second) => second.copper - first.copper)[0];
  return best ? { itemId: best.itemId, chance: best.chance } : null;
};

/** What one kill earns the whole group in Undermine Reals. Every player gets one from a boss that gives them. */
const valueReals = (dungeon: Dungeon, mobId: number, groupSize: number, { catalog: { reals }, settings, book }: DungeonContext): number =>
  settings.countsReals && reals && dungeon.realBossIds.includes(mobId) ? (valueUnits(book, reals.items) / reals.cost) * groupSize : 0;

/** The objects on the way of a run, and what each is worth. */
const valueObjects = (dungeon: Dungeon, run: DungeonRun | undefined, book: PriceBook): ObjectValue[] =>
  dungeon.objects
    .map(({ name, kind, count, loot }, index) => ({ name, kind, count: run?.objectCounts[index] ?? count, copperEach: valueUnits(book, loot) }))
    .filter(({ count }) => count > 0);

const isOpened = ({ kind }: Pick<LootableObject, 'kind'>, settings: DungeonSettings): boolean => {
  if (kind === 'herb') return settings.gathersHerbs;
  return kind === 'ore' ? settings.gathersOre : settings.opensChests;
};

/** What the kills of a run earn the whole group. */
const valueKills = (dungeon: Dungeon, mobs: readonly MobCount[], groupSize: number, context: DungeonContext) => {
  const bossIds = new Set(dungeon.bossIds);
  const kills = mobs.flatMap(({ mobId, count }) => {
    const farm = context.farms.get(mobId);
    if (!farm) return [];
    const copper = farm.value.total / KILLS;
    const coin = Math.min(copper, farm.mob.coin);
    return [{ mobId, count, farm, coin, items: copper - coin, reals: valueReals(dungeon, mobId, groupSize, context), isBoss: bossIds.has(mobId) }];
  });
  const bosses = kills
    .filter((kill) => kill.isBoss)
    .map(({ mobId, count, farm, coin, items, reals }): BossValue => ({ mobId, count, copperPerKill: coin + items + reals, bestDrop: findBestDrop(farm, context) }));
  return {
    bosses,
    killCount: sumBy(kills, ({ count }) => count),
    health: sumBy(kills, ({ count, farm }) => count * farm.health),
    gold: {
      bosses: sumBy(kills, ({ isBoss, items, count }) => (isBoss ? items * count : 0)),
      trash: sumBy(kills, ({ isBoss, items, count }) => (isBoss ? 0 : items * count)),
      coin: sumBy(kills, ({ coin, count }) => coin * count),
      reals: sumBy(kills, ({ reals, count }) => reals * count),
    },
  };
};

/** The items of a run that earn the most, with what it opens and gathers. */
const findTopItems = (dungeon: Dungeon, run: DungeonRun | undefined, drops: RunDrops, { book, settings }: DungeonContext): number[] => {
  const copper = new Map<number, number>();
  for (const [itemId, units] of [...drops.boss, ...drops.trash]) addTo(copper, itemId, units * findUnitPrice(book, itemId));
  for (const [index, object] of dungeon.objects.entries()) {
    const count = run?.objectCounts[index] ?? object.count;
    if (count === 0 || !isOpened(object, settings)) continue;
    for (const { itemId, units } of object.loot) addTo(copper, itemId, units * findUnitPrice(book, itemId) * count);
  }
  return [...copper].toSorted((first, second) => second[1] - first[1]).slice(0, TOP_ITEMS).map(([itemId]) => itemId);
};

const calculateRun = (name: string, dungeon: Dungeon, pace: RunPace, context: DungeonContext): DungeonFarm => {
  const { catalog, settings, book } = context;
  const bossRun = catalog.bossRuns[name];
  const run = settings.isBossRun ? bossRun : undefined;
  const mobs = run?.mobs ?? dungeon.mobs;
  const groupSize = dungeon.groupSize ?? GROUP_SIZE;
  const kills = valueKills(dungeon, mobs, groupSize, context);
  const drops = listDrops(name, dungeon, mobs, context);
  const objects = valueObjects(dungeon, run, book);
  const opened = objects.filter((object) => isOpened(object, settings));
  const sumOpened = (isIncluded: (object: ObjectValue) => boolean): number => sumBy(opened.filter(isIncluded), ({ copperEach, count }) => copperEach * count);

  const time = estimateTime({
    fightSeconds: kills.health / ((settings.groupDamagePerSecond * groupSize) / GROUP_SIZE),
    walkYards: findWalkYards(dungeon, kills.killCount, run, bossRun),
    killCount: kills.killCount,
    rollCount: sumBy([...drops.boss, ...drops.trash], ([itemId, units]) => (isRolled(book, itemId) ? units : 0)),
    openCount: sumBy(opened, ({ count }) => count),
  }, pace.factor);
  const gold = { ...kills.gold, chests: sumOpened(({ kind }) => kind === 'chest'), groundLoot: sumOpened(({ kind }) => kind === 'groundLoot'), gathering: sumOpened(isGathered) };
  const secondsPerRun = totalTime(time);
  const runsPerHour = secondsPerRun > 0 ? Math.min(INSTANCES_PER_HOUR, HOUR / secondsPerRun) : 0;
  const copperPerRun = sumBy(Object.values(gold), (copper) => copper);
  return {
    name,
    dungeon,
    mobs,
    killCount: kills.killCount,
    groupSize,
    time,
    pace,
    secondsPerRun,
    runsPerHour,
    gold,
    copperPerRun,
    copperPerHour: (runsPerHour * copperPerRun) / groupSize,
    bosses: kills.bosses.toSorted((first, second) => second.copperPerKill * second.count - first.copperPerKill * first.count),
    objects: objects.toSorted((first, second) => second.copperEach * second.count - first.copperEach * first.count),
    drops,
    topItems: findTopItems(dungeon, run, drops, context),
  };
};

/** What one kill in a run takes and earns the whole group. */
const calculateKill = ({ dungeon, mobs, groupSize, drops, pace }: DungeonFarm, mobId: number, context: DungeonContext): KillShare => {
  const { settings, farms, book } = context;
  const bossIds = new Set(dungeon.bossIds);
  const isBoss = bossIds.has(mobId);
  const alikeCount = sumBy(mobs, (mob) => (bossIds.has(mob.mobId) === isBoss && farms.has(mob.mobId) ? mob.count : 0));
  const rollCount = sumBy(isBoss ? drops.boss : drops.trash, ([itemId, units]) => (isRolled(book, itemId) ? units : 0));
  const farm = farms.get(mobId);
  const time = estimateTime({
    fightSeconds: (farm?.health ?? 0) / ((settings.groupDamagePerSecond * groupSize) / GROUP_SIZE),
    walkYards: 0,
    killCount: 1,
    rollCount: alikeCount > 0 ? rollCount / alikeCount : 0,
    openCount: 0,
  }, pace.factor);
  return { seconds: totalTime(time), copper: (farm?.value.total ?? 0) / KILLS + valueReals(dungeon, mobId, groupSize, context) };
};

/** A run of every dungeon that has something to kill. */
const calculateDungeons = (context: DungeonContext): DungeonFarm[] => {
  const findPace = findPaces(context);
  return Object.entries(context.catalog.dungeons)
    .map(([name, dungeon]) => calculateRun(name, dungeon, findPace(name), context))
    .filter(({ killCount }) => killCount > 0);
};

export { DEFAULT_GROUP_DAMAGE, GROUP_SIZE, WALK_SPEED, calculateDungeons, calculateKill };
export type { BossValue, DungeonCatalog, DungeonContext, DungeonFarm, DungeonSettings, KillShare, ObjectValue, RunDrops, RunGold, RunPace, RunTime };
