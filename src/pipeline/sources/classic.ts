// The 1.12 game's world, from the CMaNGOS database. It fills in what nobody has measured in WoW Forever yet, such as spawn
// counts and respawn times. `npm run classic` makes the file once.
import path from 'node:path';
import { z } from 'zod';
import { createTable } from '../../schema/codec.ts';
import { readData } from '../files.ts';

/** How often a loot table gives an item. */
interface ClassicDrop {
  /** The chance of at least one, from 0 to 1. */
  readonly chance: number;
  /** How many it gives on average. */
  readonly count: number;
  /** Whether only players on its quest see it. */
  readonly isForQuest: boolean;
}

/** Drops by item ID. */
type ClassicLoot = ReadonlyMap<number, ClassicDrop>;

interface ClassicCreature {
  /** The least and the most copper it carries. */
  readonly coin: readonly [number, number];
  readonly spawnCount: number;
  readonly respawnSeconds: number | null;
  /** How many are up at once. A spot that is one of several creatures counts in part. */
  readonly spawnsUp: number | null;
  readonly health: number | null;
  /** Yards from one spawn point to the nearest other one. */
  readonly gap: number | null;
  readonly damagePerSecond: number | null;
  readonly level: number;
  readonly typeId: number;
  readonly rank: number;
  readonly isEventOnly: boolean;
  readonly loot: ClassicLoot | null;
  readonly skins: ClassicLoot | null;
  readonly mapId: number | null;
}

/** Something that players can loot, such as a chest or a plant. */
interface ClassicObject {
  readonly name: string;
  readonly loot: ClassicLoot;
  /** The number of its row in the client's table of locks. */
  readonly lockId: number;
  readonly spawnCount: number;
  /** The least and the most times that it can be looted before it is gone. */
  readonly uses: readonly [number, number];
}

/** One spawn of an object, in world yards. */
interface ClassicSpawn {
  readonly mapId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly respawnSeconds: number;
  /** The pool that it belongs to, or 0. */
  readonly poolId: number;
}

/** An object inside a dungeon or a raid that nothing can be looted from, such as an altar, and where it stands in world yards. */
interface ClassicFixture {
  readonly name: string;
  readonly places: readonly Pick<ClassicSpawn, 'mapId' | 'x' | 'y' | 'z'>[];
}

/** One spawn of a creature inside a dungeon, a raid, or a battleground, in world yards. */
interface InstanceSpawn {
  readonly mapId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** How many are there on average, which is less than one for a spot that several creatures share. */
  readonly count: number;
  /** How many yards it wanders, or the corners of its path as x, y, z after x, y, z. */
  readonly roams: number | readonly number[] | null;
}

interface ClassicItem {
  readonly name: string;
  /** Copper that a vendor pays for one. */
  readonly vendorPrice: number;
  readonly bindsOnPickup: boolean;
  /** The game's number for what kind of item it is, such as 2 for a weapon. */
  readonly classId: number;
  /** The game's number for what kind it is within its class, such as 4 for a mace. */
  readonly subclassId: number;
  /** The game's number for its quality, from 0 for a poor one. */
  readonly quality: number;
  readonly stackSize: number;
}

/** A group of spawns of which only some are up at once. */
interface ClassicPool {
  /** The most that are up at once, or 0 for no limit. */
  readonly limit: number;
  /** The pool that it belongs to, or 0. */
  readonly parentId: number;
}

const storedDrop = z.union([z.tuple([z.number(), z.number()]), z.tuple([z.number(), z.number(), z.literal(1)])]);
const lootSchema = createTable(
  z.codec(storedDrop, z.custom<ClassicDrop>(), {
    decode: ([chance, count, quest]): ClassicDrop => ({ chance, count, isForQuest: quest === 1 }),
    encode: ({ chance, count, isForQuest }): z.output<typeof storedDrop> => (isForQuest ? [chance, count, 1] : [chance, count]),
  }),
);

const range = z.tuple([z.number(), z.number()]);
const storedCreature = z.strictObject({
  gold: range,
  spawns: z.number(),
  respawn: z.number().optional(),
  live: z.number().optional(),
  hp: z.number().optional(),
  gap: z.number().optional(),
  dps: z.number().optional(),
  level: z.number(),
  type: z.number(),
  rank: z.number(),
  event: z.literal(1).optional(),
  loot: lootSchema.optional(),
  skin: lootSchema.optional(),
  map: z.number().optional(),
});
const creatureSchema = storedCreature.transform((stored): ClassicCreature => ({
  coin: stored.gold,
  spawnCount: stored.spawns,
  respawnSeconds: stored.respawn ?? null,
  spawnsUp: stored.live ?? null,
  health: stored.hp ?? null,
  gap: stored.gap ?? null,
  damagePerSecond: stored.dps ?? null,
  level: stored.level,
  typeId: stored.type,
  rank: stored.rank,
  isEventOnly: stored.event === 1,
  loot: stored.loot ?? null,
  skins: stored.skin ?? null,
  mapId: stored.map ?? null,
}));

const objectSchema = z
  .strictObject({ name: z.string(), loot: lootSchema, lock: z.number(), spawns: z.number(), uses: range.optional() })
  .transform(({ name, loot, lock, spawns, uses }): ClassicObject => ({ name, loot, lockId: lock, spawnCount: spawns, uses: uses ?? [1, 1] }));

const spawnSchema = z
  .tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()])
  .transform(([mapId, x, y, height, respawnSeconds, poolId]): ClassicSpawn => ({ mapId, x, y, z: height, respawnSeconds, poolId }));

const instanceSpawnSchema = z
  .tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.union([z.number(), z.array(z.number())]).optional()])
  .transform(([mapId, x, y, height, count, roams]): InstanceSpawn => ({ mapId, x, y, z: height, count, roams: roams ?? null }));

const itemSchema = z
  .tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number(), z.string()])
  .transform(([vendorPrice, bonding, classId, subclassId, quality, stackSize, name]): ClassicItem => ({ name, vendorPrice, bindsOnPickup: bonding === 1, classId, subclassId, quality, stackSize }));

const fixtureSchema = z.tuple([z.string(), z.array(z.tuple([z.number(), z.number(), z.number(), z.number()]))]).transform(
  ([name, places]): ClassicFixture => ({ name, places: places.map(([mapId, x, y, height]) => ({ mapId, x, y, z: height })) }),
);

const poolSchema = range.transform(([limit, parentId]): ClassicPool => ({ limit, parentId }));

const FILE = path.resolve(import.meta.dirname, '../../../source/classic.json.gz');

const classicSchema = z.object({
  items: createTable(itemSchema),
  creatures: createTable(creatureSchema),
  objects: createTable(objectSchema),
  nodes: createTable(z.array(spawnSchema)),
  inside: createTable(z.array(instanceSpawnSchema)),
  fixtures: createTable(fixtureSchema),
  pools: createTable(poolSchema),
  fishing: createTable(lootSchema),
  crafted: z.array(z.number()),
  vendor: z.array(z.number()),
});

/** Everything that the 1.12 game's database says, by ID. */
interface ClassicWorld {
  readonly items: ReadonlyMap<number, ClassicItem>;
  readonly creatures: ReadonlyMap<number, ClassicCreature>;
  readonly objects: ReadonlyMap<number, ClassicObject>;
  /** Every spawn of each object. */
  readonly objectSpawns: ReadonlyMap<number, readonly ClassicSpawn[]>;
  /** The spawns of each creature inside an instance. */
  readonly instanceSpawns: ReadonlyMap<number, readonly InstanceSpawn[]>;
  /** The objects inside dungeons and raids that aren't in `objects`. */
  readonly fixtures: ReadonlyMap<number, ClassicFixture>;
  readonly pools: ReadonlyMap<number, ClassicPool>;
  /** What open water gives, by zone ID. */
  readonly fishing: ReadonlyMap<number, ClassicLoot>;
  /** The items that a profession makes. */
  readonly craftedItemIds: ReadonlySet<number>;
  /** The items that vendors have an endless stock of. */
  readonly vendorItemIds: ReadonlySet<number>;
}

const readClassicWorld = (): ClassicWorld => {
  const { items, creatures, objects, nodes, inside, fixtures, pools, fishing, crafted, vendor } = readData(FILE, classicSchema);
  return { items, creatures, objects, objectSpawns: nodes, instanceSpawns: inside, fixtures, pools, fishing, craftedItemIds: new Set(crafted), vendorItemIds: new Set(vendor) };
};

export { readClassicWorld };
export type { ClassicCreature, ClassicDrop, ClassicFixture, ClassicItem, ClassicLoot, ClassicObject, ClassicPool, ClassicSpawn, ClassicWorld, InstanceSpawn };
