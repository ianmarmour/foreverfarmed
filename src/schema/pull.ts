import { z } from 'zod';
import { createTable } from './codec.ts';

/** How hard a mob is to fight. */
interface Fighter {
  readonly health: number;
  readonly damagePerSecond: number;
  readonly isElite: boolean;
}

/** Another mob that joins a pull, and how many of it. */
interface Joiner {
  readonly mobId: number;
  readonly count: number;
}

/** Spawn points of a mob where the same others join. */
interface CrowdedSpawns {
  readonly spawnCount: number;
  readonly joiners: readonly Joiner[];
}

/** What joins the pulls of one mob. */
interface MobPulls {
  readonly spawnCount: number;
  /** The spawn points where something joins. Nothing joins at the others. */
  readonly crowded: readonly CrowdedSpawns[];
}

/** `fights.json`: what comes along when a player pulls a mob in the open world. */
interface PullTable {
  /** The mobs that join, by mob ID. */
  readonly fighters: ReadonlyMap<number, Fighter>;
  readonly pulls: ReadonlyMap<number, MobPulls>;
}

const storedFighter = z.tuple([z.number(), z.number(), z.number()]);
const fighterSchema = z.codec(storedFighter, z.custom<Fighter>(), {
  decode: ([health, damagePerSecond, isElite]): Fighter => ({ health, damagePerSecond, isElite: isElite === 1 }),
  encode: ({ health, damagePerSecond, isElite }): z.output<typeof storedFighter> => [health, damagePerSecond, Number(isElite)],
});

const storedJoiner = z.tuple([z.number(), z.number()]);
const joinerSchema = z.codec(storedJoiner, z.custom<Joiner>(), {
  decode: ([mobId, count]): Joiner => ({ mobId, count }),
  encode: ({ mobId, count }): z.output<typeof storedJoiner> => [mobId, count],
});

const storedCrowd = z.tuple([z.number(), z.array(joinerSchema)]);
const crowdSchema = z.codec(storedCrowd, z.custom<CrowdedSpawns>(), {
  decode: ([spawnCount, joiners]): CrowdedSpawns => ({ spawnCount, joiners }),
  encode: ({ spawnCount, joiners }): z.output<typeof storedCrowd> => [spawnCount, [...joiners]],
});

const storedPulls = z.tuple([z.number(), z.array(crowdSchema)]);
const mobPullsSchema = z.codec(storedPulls, z.custom<MobPulls>(), {
  decode: ([spawnCount, crowded]): MobPulls => ({ spawnCount, crowded }),
  encode: ({ spawnCount, crowded }): z.output<typeof storedPulls> => [spawnCount, [...crowded]],
});

const storedTable = z.strictObject({ mobs: createTable(fighterSchema), pulls: createTable(mobPullsSchema) });
/** `fights.json`. */
const pullTableSchema = z.codec(storedTable, z.custom<PullTable>(), {
  decode: ({ mobs, pulls }): PullTable => ({ fighters: mobs, pulls }),
  encode: ({ fighters, pulls }): z.output<typeof storedTable> => ({ mobs: fighters, pulls }),
});

export { pullTableSchema };
export type { CrowdedSpawns, Fighter, Joiner, MobPulls, PullTable };
