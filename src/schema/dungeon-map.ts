import { z } from 'zod';
import { type DungeonRun, type MobCount, dungeonRunSchema, mobCountSchema } from './dungeon.ts';

/** A place in a dungeon: yards east and south of the picture's corner, and its height. */
interface DungeonPoint {
  readonly east: number;
  readonly south: number;
  readonly height: number;
}

/** Where a mob stands. */
interface DungeonSpot {
  readonly point: DungeonPoint;
  /** The mobs that can stand there, with how many on average. */
  readonly mobs: readonly MobCount[];
}

/** Mobs that are fought together. */
interface DungeonPull {
  /** Where on the way it is, as an index in `way`. */
  readonly at: number;
  readonly bossId: number | null;
  readonly spots: readonly DungeonSpot[];
}

/** A quest close to the way. */
interface QuestStop {
  /** Where on the way to turn off for it, as an index in `way`. */
  readonly at: number;
  readonly point: DungeonPoint;
  /** Who or what is there. */
  readonly target: string;
  readonly quests: readonly string[];
}

/** A pack that the run leaves standing. */
interface SkippedPack {
  /** How many yards it is from the way. */
  readonly distance: number;
  readonly spots: readonly DungeonSpot[];
}

/** `dungeon-maps/<map>.json`: a dungeon's route on its map. */
interface DungeonMap {
  /** The picture's width and height in yards. North is up. */
  readonly size: readonly [number, number];
  /** The line that the group walks. */
  readonly way: readonly DungeonPoint[];
  /** Yards walked at each point of `way`. */
  readonly walkedYards: readonly number[];
  /** The pulls in order. */
  readonly pulls: readonly DungeonPull[];
  readonly quests: readonly QuestStop[];
  readonly skipped: readonly SkippedPack[];
  /** The mobs that a run kills whose place isn't known. */
  readonly unplaced: readonly MobCount[];
  /** Where on the way each part of the map starts, for a map in several parts. */
  readonly partStarts: readonly number[];
  readonly run: DungeonRun;
}

/** `dungeon-maps/<map>.floors.json`: the floor near the route, for the 3D view. */
interface DungeonFloors {
  readonly lowestHeight: number;
  /**
   * Base64 of 16-bit whole numbers, three for each square yard of floor: yards east, yards south, and twentieths of a yard
   * above `lowestHeight`.
   */
  readonly squares: string;
}

const storedPoint = z.tuple([z.number(), z.number(), z.number()]);
const pointSchema = z.codec(storedPoint, z.custom<DungeonPoint>(), {
  decode: ([east, south, height]): DungeonPoint => ({ east, south, height }),
  encode: ({ east, south, height }): z.output<typeof storedPoint> => [east, south, height],
});

const storedSpot = z.tuple([z.number(), z.number(), z.number(), z.array(mobCountSchema)]);
const spotSchema = z.codec(storedSpot, z.custom<DungeonSpot>(), {
  decode: ([east, south, height, mobs]): DungeonSpot => ({ point: { east, south, height }, mobs }),
  encode: ({ point, mobs }): z.output<typeof storedSpot> => [point.east, point.south, point.height, [...mobs]],
});

const storedPull = z.strictObject({ at: z.number(), boss: z.number().optional(), spots: z.array(spotSchema) });
const pullSchema = z.codec(storedPull, z.custom<DungeonPull>(), {
  decode: ({ at, boss, spots }): DungeonPull => ({ at, bossId: boss ?? null, spots }),
  encode: ({ at, bossId, spots }): z.output<typeof storedPull> => ({ at, ...(bossId === null ? {} : { boss: bossId }), spots: [...spots] }),
});

const storedQuest = z.tuple([z.number(), pointSchema, z.string(), z.array(z.string())]);
const questSchema = z.codec(storedQuest, z.custom<QuestStop>(), {
  decode: ([at, point, target, quests]): QuestStop => ({ at, point, target, quests }),
  encode: ({ at, point, target, quests }): z.output<typeof storedQuest> => [at, point, target, [...quests]],
});

const storedPack = z.strictObject({ off: z.number(), spots: z.array(spotSchema) });
const packSchema = z.codec(storedPack, z.custom<SkippedPack>(), {
  decode: ({ off, spots }): SkippedPack => ({ distance: off, spots }),
  encode: ({ distance, spots }): z.output<typeof storedPack> => ({ off: distance, spots: [...spots] }),
});

const storedMap = z.strictObject({
  size: z.tuple([z.number(), z.number()]),
  way: z.array(pointSchema),
  walked: z.array(z.number()),
  pulls: z.array(pullSchema),
  quests: z.array(questSchema),
  left: z.array(packSchema),
  also: z.array(mobCountSchema),
  parts: z.array(z.number()).optional(),
  run: dungeonRunSchema,
});
/** `dungeon-maps/<map>.json`. */
const dungeonMapSchema = z.codec(storedMap, z.custom<DungeonMap>(), {
  decode: ({ size, way, walked, pulls, quests, left, also, parts, run }): DungeonMap => ({
    size,
    way,
    walkedYards: walked,
    pulls,
    quests,
    skipped: left,
    unplaced: also,
    partStarts: parts ?? [],
    run,
  }),
  encode: (map): z.output<typeof storedMap> => ({
    size: [...map.size],
    way: [...map.way],
    walked: [...map.walkedYards],
    pulls: [...map.pulls],
    quests: [...map.quests],
    left: [...map.skipped],
    also: [...map.unplaced],
    ...(map.partStarts.length > 0 ? { parts: [...map.partStarts] } : {}),
    run: map.run,
  }),
});

const storedFloors = z.tuple([z.number(), z.string()]);
/** `dungeon-maps/<map>.floors.json`. */
const dungeonFloorsSchema = z.codec(storedFloors, z.custom<DungeonFloors>(), {
  decode: ([lowestHeight, squares]): DungeonFloors => ({ lowestHeight, squares }),
  encode: ({ lowestHeight, squares }): z.output<typeof storedFloors> => [lowestHeight, squares],
});

export { dungeonFloorsSchema, dungeonMapSchema };
export type { DungeonFloors, DungeonMap, DungeonPoint, DungeonPull, DungeonSpot, QuestStop, SkippedPack };
