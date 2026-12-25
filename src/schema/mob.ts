import { z } from 'zod';
import { createTable, createWord, hasBit, packBits } from './codec.ts';

/** A mob's kind. */
type MobRank = 'normal' | 'elite' | 'rareElite' | 'boss' | 'rare';

/** The kind of place where a mob lives. */
type PlaceKind = 'world' | 'dungeon' | 'raid' | 'battleground' | 'town' | 'unknown';

/** The lowest and highest level of a mob, or 0 when nobody has recorded one. */
interface LevelRange {
  readonly low: number;
  readonly high: number;
}

/** One item in a loot table. */
interface Drop {
  readonly itemId: number;
  /** Percent of kills that give it. */
  readonly chance: number;
  /** Units a kill gives on average. */
  readonly units: number;
  /** Whether it drops only for players on its quest. */
  readonly isQuestOnly: boolean;
  readonly isRateUnknown: boolean;
  /** Whether its rate was measured on corpses skinned in WoW Forever. */
  readonly isSkinningMeasured: boolean;
  /** Whether its rate was measured on at least 10 corpses in WoW Forever. */
  readonly isMeasured: boolean;
  /** Whether it is in the 1.12 table and nobody has seen it in WoW Forever. */
  readonly isUnseen: boolean;
  /** Whether its rate comes from a few corpses with nothing to compare it with. */
  readonly isRough: boolean;
}

/** A mob and what is known about farming it. */
interface Mob {
  readonly id: number;
  readonly name: string;
  readonly levels: LevelRange;
  readonly rank: MobRank;
  readonly place: string;
  readonly placeKind: PlaceKind;
  readonly spawnCount: number;
  /** How many are up at once, which is fewer than `spawnCount` when spawns share a pool. */
  readonly spawnsUp: number;
  readonly respawnSeconds: number | null;
  /** Yards between neighboring spawn points. */
  readonly spawnGap: number | null;
  readonly health: number | null;
  readonly damagePerSecond: number;
  /** Copper a corpse holds on average, apart from its items. */
  readonly coin: number;
  /** Corpses that players have recorded in WoW Forever. */
  readonly corpsesSeen: number;
  /** Its likeliest drops. The full table is in its loot pool. */
  readonly topDrops: readonly Drop[];
  /** How many items its full loot table has. */
  readonly dropCount: number;
  readonly isFactionNpc: boolean;
  readonly isEventOnly: boolean;
  /** Whether it only comes when a player, a quest, or another mob summons it. */
  readonly isSummoned: boolean;
  /** Whether WoW Forever added it. */
  readonly isNew: boolean;
  readonly isSkinnable: boolean;
  readonly isCoinMeasured: boolean;
  /** Whether the game shows a skull instead of its level. */
  readonly isSkullLevel: boolean;
  /** Whether its level and health are typical ones for its dungeon. */
  readonly isEstimated: boolean;
}

/** A spot on a zone map, in percent of its width and height. */
interface MapPoint {
  readonly x: number;
  readonly y: number;
}

/** Everything a mob gives, and where it stands. */
interface LootPool {
  readonly drops: readonly Drop[];
  readonly skins: readonly Drop[];
  /** Its spawn points by zone ID. */
  readonly spawnPoints: ReadonlyMap<number, readonly MapPoint[]>;
}

const POINTS_PER_PERCENT = 10;

const storedDrop = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const dropSchema = z.codec(storedDrop, z.custom<Drop>(), {
  decode: ([itemId, chance, units, flags]): Drop => ({
    itemId,
    chance,
    units,
    isQuestOnly: hasBit(flags, 1),
    isRateUnknown: hasBit(flags, 2),
    isSkinningMeasured: hasBit(flags, 4),
    isMeasured: hasBit(flags, 8),
    isUnseen: hasBit(flags, 16),
    isRough: hasBit(flags, 32),
  }),
  encode: (drop): z.output<typeof storedDrop> => {
    const flags = packBits([[drop.isQuestOnly, 1], [drop.isRateUnknown, 2], [drop.isSkinningMeasured, 4], [drop.isMeasured, 8], [drop.isUnseen, 16], [drop.isRough, 32]]);
    return [drop.itemId, drop.chance, drop.units, flags];
  },
});

const rankSchema = createWord([[0, 'normal'], [1, 'elite'], [2, 'rareElite'], [3, 'boss'], [4, 'rare']]);
const placeKindSchema = createWord([['w', 'world'], ['d', 'dungeon'], ['r', 'raid'], ['b', 'battleground'], ['t', 'town'], ['u', 'unknown']]);

const storedMob = z.tuple([
  z.number(), // ID
  z.string(), // name
  z.number(), // lowest level
  z.number(), // highest level
  rankSchema,
  z.string(), // place
  placeKindSchema,
  z.number(), // spawns
  z.number(), // coin
  z.number(), // corpses seen
  z.number(), // flags
  z.array(dropSchema),
  z.number(), // drops in the full table
  z.number(), // respawn seconds, 0 when unknown
  z.number(), // spawns up at once
  z.number(), // health, 0 when unknown
  z.number(), // yards between spawns, 0 when unknown
  z.number(), // damage a second
]);

const packMobFlags = (mob: Mob): number =>
  packBits([
    [mob.isFactionNpc, 1],
    [mob.isEventOnly, 2],
    [mob.isNew, 4],
    [mob.isSkinnable, 8],
    [mob.isCoinMeasured, 16],
    [mob.isSkullLevel, 32],
    [mob.isEstimated, 64],
    [mob.isSummoned, 128],
  ]);

const mobSchema = z.codec(storedMob, z.custom<Mob>(), {
  decode: ([id, name, low, high, rank, place, placeKind, spawnCount, coin, corpsesSeen, flags, topDrops, dropCount, respawn, spawnsUp, health, gap, damagePerSecond]): Mob => ({
    id,
    name,
    levels: { low, high },
    rank,
    place,
    placeKind,
    spawnCount,
    spawnsUp,
    respawnSeconds: respawn || null,
    spawnGap: gap || null,
    health: health || null,
    damagePerSecond,
    coin,
    corpsesSeen,
    topDrops,
    dropCount,
    isFactionNpc: hasBit(flags, 1),
    isEventOnly: hasBit(flags, 2),
    isNew: hasBit(flags, 4),
    isSkinnable: hasBit(flags, 8),
    isCoinMeasured: hasBit(flags, 16),
    isSkullLevel: hasBit(flags, 32),
    isEstimated: hasBit(flags, 64),
    isSummoned: hasBit(flags, 128),
  }),
  encode: (mob): z.output<typeof storedMob> => [
    mob.id,
    mob.name,
    mob.levels.low,
    mob.levels.high,
    mob.rank,
    mob.place,
    mob.placeKind,
    mob.spawnCount,
    mob.coin,
    mob.corpsesSeen,
    packMobFlags(mob),
    [...mob.topDrops],
    mob.dropCount,
    mob.respawnSeconds ?? 0,
    mob.spawnsUp,
    mob.health ?? 0,
    mob.spawnGap ?? 0,
    mob.damagePerSecond,
  ],
});

const pointsSchema = z.codec(z.array(z.number()), z.custom<readonly MapPoint[]>(), {
  decode: (flat): readonly MapPoint[] =>
    flat.flatMap((value, index) => (index % 2 === 0 ? [{ x: value / POINTS_PER_PERCENT, y: (flat[index + 1] ?? 0) / POINTS_PER_PERCENT }] : [])),
  encode: (points): number[] => points.flatMap(({ x, y }) => [Math.round(x * POINTS_PER_PERCENT), Math.round(y * POINTS_PER_PERCENT)]),
});

const storedPool = z.strictObject({ l: z.array(dropSchema), s: z.array(dropSchema), m: createTable(pointsSchema) });
const lootPoolSchema = z.codec(storedPool, z.custom<LootPool>(), {
  decode: ({ l: drops, s: skins, m: spawnPoints }): LootPool => ({ drops, skins, spawnPoints }),
  encode: ({ drops, skins, spawnPoints }): z.output<typeof storedPool> => ({ l: [...drops], s: [...skins], m: spawnPoints }),
});

/** `loot/mobs.json`: every mob. */
const mobsSchema = z.array(mobSchema);
/** `loot/pool/<n>.json`: the loot pools of the mobs whose ID leaves the remainder `n`, by mob ID. */
const lootPoolsSchema = createTable(lootPoolSchema);

export { lootPoolsSchema, mobsSchema };
export type { Drop, LevelRange, LootPool, MapPoint, Mob, MobRank, PlaceKind };
