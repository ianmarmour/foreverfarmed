// `state/dungeons/spawns.json`: where everything in the dungeons stands. The dungeons step writes it for the
// dungeon-routes step.
import { z } from 'zod';

/** A place inside a dungeon, in world yards. */
interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A mob that stands somewhere. */
interface MobSpawn extends Place {
  readonly mobId: number;
  /** How many are there on average, which is less than one for a spot that several mobs share. */
  readonly count: number;
  /** How many yards it wanders, or the corners of its path as x, y, z after x, y, z. */
  readonly roams: number | readonly number[] | null;
}

/** A chest, a plant, or something else to loot. */
interface ObjectSpawn extends Place {
  readonly objectId: number;
  /** How many are there on average, which is less than one in a pool that keeps only some of them up. */
  readonly count: number;
}

/** Everything inside one dungeon, or one wing of a dungeon. */
interface RunSpawns {
  readonly mapId: number;
  /** The dungeon that a wing belongs to, or the dungeon's own name. */
  readonly place: string;
  /** The mobs that attack nobody. */
  readonly calmIds: readonly number[];
  readonly mobs: readonly MobSpawn[];
  readonly objects: readonly ObjectSpawn[];
}

/** The spawns of every dungeon whose spawns are known. */
interface DungeonSpawns {
  /** How many times less fully Wowhead records the other mobs than the bosses, whose corpses all five players loot. */
  readonly trashFactor: number;
  readonly runs: Readonly<Record<string, RunSpawns>>;
}

const place = [z.number(), z.number(), z.number(), z.number(), z.number()] as const;
const storedMob = z.union([z.tuple([...place]), z.tuple([...place, z.union([z.number(), z.array(z.number())])])]);
const mobSpawnSchema = z.codec(storedMob, z.custom<MobSpawn>(), {
  decode: ([mobId, x, y, height, count, roams]): MobSpawn => ({ mobId, x, y, z: height, count, roams: roams ?? null }),
  encode: ({ mobId, x, y, z: height, count, roams }): z.output<typeof storedMob> =>
    roams === null ? [mobId, x, y, height, count] : [mobId, x, y, height, count, typeof roams === 'number' ? roams : [...roams]],
});

const storedObject = z.tuple([...place]);
const objectSpawnSchema = z.codec(storedObject, z.custom<ObjectSpawn>(), {
  decode: ([objectId, x, y, height, count]): ObjectSpawn => ({ objectId, x, y, z: height, count }),
  encode: ({ objectId, x, y, z: height, count }): z.output<typeof storedObject> => [objectId, x, y, height, count],
});

const storedRun = z.strictObject({ map: z.number(), place: z.string(), calm: z.array(z.number()), mobs: z.array(mobSpawnSchema), things: z.array(objectSpawnSchema) });
const runSpawnsSchema = z.codec(storedRun, z.custom<RunSpawns>(), {
  decode: ({ map, calm, things, ...run }): RunSpawns => ({ mapId: map, calmIds: calm, objects: things, ...run }),
  encode: ({ mapId, place: name, calmIds, mobs, objects }): z.output<typeof storedRun> => ({ map: mapId, place: name, calm: [...calmIds], mobs: [...mobs], things: [...objects] }),
});

const storedSpawns = z.strictObject({ missed: z.number(), runs: z.record(z.string(), runSpawnsSchema) });
const dungeonSpawnsSchema = z.codec(storedSpawns, z.custom<DungeonSpawns>(), {
  decode: ({ missed, runs }): DungeonSpawns => ({ trashFactor: missed, runs }),
  encode: ({ trashFactor, runs }): z.output<typeof storedSpawns> => ({ missed: trashFactor, runs }),
});

export { dungeonSpawnsSchema };
export type { DungeonSpawns, MobSpawn, ObjectSpawn, Place, RunSpawns };
