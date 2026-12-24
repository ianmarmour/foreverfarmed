import { z } from 'zod';
import type { LevelRange } from './mob.ts';
import { createWord } from './codec.ts';

/** How many of a mob a run has, which is a fraction for one that isn't there every time. */
interface MobCount {
  readonly mobId: number;
  readonly count: number;
}

/** How many units of an item something gives on average. */
interface ItemUnits {
  readonly itemId: number;
  readonly units: number;
}

/** Something inside a dungeon that can be looted, apart from mobs. */
interface LootableObject {
  readonly objectId: number;
  readonly name: string;
  readonly kind: 'chest' | 'groundLoot' | 'herb' | 'ore';
  /** The profession skill it needs, or 0. */
  readonly skill: number;
  readonly count: number;
  /** What one opening gives. */
  readonly loot: readonly ItemUnits[];
}

/** One dungeon, or one wing of a dungeon. */
interface Dungeon {
  readonly levels: LevelRange;
  readonly mobs: readonly MobCount[];
  readonly bossIds: readonly number[];
  readonly objects: readonly LootableObject[];
  /** How many packs its mobs stand in, when their places are known. */
  readonly packCount: number | null;
  /** Yards through all its packs, when their places are known. */
  readonly walkYards: number | null;
  /** How many players it is for, when that isn't five. */
  readonly groupSize: number | null;
  /** The bosses that give each player an Undermine Real once a day. */
  readonly realBossIds: readonly number[];
  /** Whether its mob counts come from kills that players recorded. */
  readonly isCountedFromKills: boolean;
}

/** The quickest run through the bosses of one dungeon. */
interface DungeonRun {
  /** The mobs it kills. */
  readonly mobs: readonly MobCount[];
  /** How many of each of the dungeon's `objects` are near the way. */
  readonly objectCounts: readonly number[];
  readonly walkYards: number | null;
  /** The name of its map in `dungeon-maps/`. */
  readonly map: string | null;
}

/** How long groups that know the place take. */
interface RecordedTime {
  readonly minutes: number;
  /** How many recorded runs that comes from. */
  readonly runs: number;
  /** The dungeons that the time covers together. */
  readonly dungeons: readonly string[];
}

/** An item from a dungeon's combined loot table. */
interface DungeonDrop {
  readonly itemId: number;
  readonly unitsPerFullClear: number;
  readonly unitsPerBossRun: number;
}

/** Everything that the bosses and the other mobs of a dungeon give. */
interface DungeonLoot {
  readonly boss: readonly DungeonDrop[];
  readonly trash: readonly DungeonDrop[];
  /** What skinning every corpse adds. */
  readonly skins: { readonly boss: readonly DungeonDrop[]; readonly trash: readonly DungeonDrop[] };
}

/** `reals.json`: what a Tarnished Undermine Real buys. */
interface RealExchange {
  /** The item ID of the crate that Reals buy. */
  readonly crate: number;
  /** How many Reals a crate costs. */
  readonly cost: number;
  /** How many openings `items` comes from. */
  readonly opened: number;
  /** What a crate holds on average. */
  readonly items: readonly ItemUnits[];
}

const storedCount = z.tuple([z.number(), z.number()]);
const mobCountSchema = z.codec(storedCount, z.custom<MobCount>(), {
  decode: ([mobId, count]): MobCount => ({ mobId, count }),
  encode: ({ mobId, count }): z.output<typeof storedCount> => [mobId, count],
});

const storedUnits = z.tuple([z.number(), z.number()]);
const itemUnitsSchema = z.codec(storedUnits, z.custom<ItemUnits>(), {
  decode: ([itemId, units]): ItemUnits => ({ itemId, units }),
  encode: ({ itemId, units }): z.output<typeof storedUnits> => [itemId, units],
});

const objectKindSchema = createWord([['c', 'chest'], ['g', 'groundLoot'], ['h', 'herb'], ['o', 'ore']]);
const storedObject = z.tuple([z.string(), objectKindSchema, z.number(), z.number(), z.array(itemUnitsSchema), z.number()]);
const objectSchema = z.codec(storedObject, z.custom<LootableObject>(), {
  decode: ([name, kind, skill, count, loot, objectId]): LootableObject => ({ objectId, name, kind, skill, count, loot }),
  encode: ({ objectId, name, kind, skill, count, loot }): z.output<typeof storedObject> => [name, kind, skill, count, [...loot], objectId],
});

const storedDungeon = z.strictObject({
  lv: z.tuple([z.number(), z.number()]),
  mobs: z.array(mobCountSchema),
  boxes: z.array(objectSchema),
  packs: z.number().optional(),
  walk: z.number().optional(),
  group: z.number().optional(),
  bosses: z.array(z.number()).optional(),
  few: z.number().optional(),
  reals: z.array(z.number()).optional(),
});
const dungeonSchema = z.codec(storedDungeon, z.custom<Dungeon>(), {
  decode: ({ lv: [low, high], mobs, boxes, packs, walk, group, bosses, few, reals }): Dungeon => ({
    levels: { low, high },
    mobs,
    bossIds: bosses ?? [],
    objects: boxes,
    packCount: packs ?? null,
    walkYards: walk ?? null,
    groupSize: group ?? null,
    realBossIds: reals ?? [],
    isCountedFromKills: few === 1,
  }),
  encode: (dungeon): z.output<typeof storedDungeon> => ({
    lv: [dungeon.levels.low, dungeon.levels.high],
    mobs: [...dungeon.mobs],
    boxes: [...dungeon.objects],
    ...(dungeon.packCount === null ? {} : { packs: dungeon.packCount }),
    ...(dungeon.walkYards === null ? {} : { walk: dungeon.walkYards }),
    ...(dungeon.groupSize === null ? {} : { group: dungeon.groupSize }),
    bosses: [...dungeon.bossIds],
    ...(dungeon.isCountedFromKills ? { few: 1 } : {}),
    ...(dungeon.realBossIds.length > 0 ? { reals: [...dungeon.realBossIds] } : {}),
  }),
});
/** `dungeons.json`: every dungeon by name. */
const dungeonsSchema = z.record(z.string(), dungeonSchema);

const storedRun = z.strictObject({ mobs: z.array(mobCountSchema), boxes: z.array(z.number()), walk: z.number().optional(), map: z.string().optional() });
const dungeonRunSchema = z.codec(storedRun, z.custom<DungeonRun>(), {
  decode: ({ mobs, boxes, walk, map }): DungeonRun => ({ mobs, objectCounts: boxes, walkYards: walk ?? null, map: map ?? null }),
  encode: ({ mobs, objectCounts, walkYards, map }): z.output<typeof storedRun> => ({
    mobs: [...mobs],
    boxes: [...objectCounts],
    ...(walkYards === null ? {} : { walk: walkYards }),
    ...(map === null ? {} : { map }),
  }),
});
/** `dungeon-runs.json`: the quickest boss run of every dungeon, by its name. */
const dungeonRunsSchema = z.record(z.string(), dungeonRunSchema);

const storedTime = z.tuple([z.number(), z.number(), z.array(z.string())]);
/** `dungeon-times.json`. */
const recordedTimesSchema = z.array(
  z.codec(storedTime, z.custom<RecordedTime>(), {
    decode: ([minutes, runs, dungeons]): RecordedTime => ({ minutes, runs, dungeons }),
    encode: ({ minutes, runs, dungeons }): z.output<typeof storedTime> => [minutes, runs, [...dungeons]],
  }),
);

const storedDrop = z.tuple([z.number(), z.number(), z.number()]);
const dungeonDropSchema = z.codec(storedDrop, z.custom<DungeonDrop>(), {
  decode: ([itemId, unitsPerFullClear, unitsPerBossRun]): DungeonDrop => ({ itemId, unitsPerFullClear, unitsPerBossRun }),
  encode: ({ itemId, unitsPerFullClear, unitsPerBossRun }): z.output<typeof storedDrop> => [itemId, unitsPerFullClear, unitsPerBossRun],
});
const dungeonDropsSchema = z.array(dungeonDropSchema).readonly();
/** `dungeon-pools.json`: the combined loot table of every dungeon, by its name. */
const dungeonLootSchema = z.record(
  z.string(),
  z.strictObject({ boss: dungeonDropsSchema, trash: dungeonDropsSchema, skins: z.strictObject({ boss: dungeonDropsSchema, trash: dungeonDropsSchema }) }),
);

/** `reals.json`. */
const realExchangeSchema = z.strictObject({ crate: z.number(), cost: z.number(), opened: z.number(), items: z.array(itemUnitsSchema) });

export { dungeonLootSchema, dungeonRunSchema, dungeonRunsSchema, dungeonsSchema, mobCountSchema, realExchangeSchema, recordedTimesSchema };
export type { Dungeon, DungeonDrop, DungeonLoot, DungeonRun, ItemUnits, LootableObject, MobCount, RealExchange, RecordedTime };
