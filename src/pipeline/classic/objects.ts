// Describes the objects of the 1.12 game: chests, plants, and veins with their spawns, and what quests have players click.
import { roundTo } from '../round.ts';
import type { ClassicFixture, ClassicObject, ClassicPool, ClassicSpawn } from '../sources/classic.ts';
import { CONTINENTS } from './creatures.ts';
import type { Dump } from './dump.ts';
import { type LootTables, rollTables } from './loot-chances.ts';
import { type ObjectKind, type ObjectSpawn, TABLES } from './tables.ts';

const LOOTABLE_TYPE = 3;
/** Quest givers, chests without loot, and what a quest has a player use. */
const CLICKED_TYPES: ReadonlySet<number> = new Set([2, LOOTABLE_TYPE, 10]);

const roundPlace = ({ place: { mapId, x, y, z } }: ObjectSpawn): ObjectSpawn['place'] => ({ mapId, x: roundTo(x, 1), y: roundTo(y, 1), z: roundTo(z, 1) });

const countUses = ({ data: { leastUses, mostUses } }: ObjectKind): ClassicObject['uses'] => (mostUses > 1 ? [Math.max(1, leastUses), mostUses] : [1, 1]);

const listObjects = (dump: Dump, spawns: readonly ObjectSpawn[], references: LootTables): ReadonlyMap<number, ClassicObject> => {
  const lootOf = rollTables(dump.getRows(TABLES.objectLoot), references);
  const spawnsOf = Map.groupBy(spawns, ({ objectId }) => objectId);
  const objects = dump.getRows(TABLES.objects).flatMap((kind): [number, ClassicObject][] => {
    const loot = kind.typeId === LOOTABLE_TYPE ? lootOf.get(kind.data.lootId) : undefined;
    return loot ? [[kind.objectId, { name: kind.name, loot, lockId: kind.data.lockId, spawnCount: spawnsOf.get(kind.objectId)?.length ?? 0, uses: countUses(kind) }]] : [];
  });
  return new Map(objects);
};

/** Lists the spawns of every object that players can loot. */
const listObjectSpawns = (dump: Dump, spawns: readonly ObjectSpawn[], objects: ReadonlyMap<number, ClassicObject>): ReadonlyMap<number, readonly ClassicSpawn[]> => {
  const poolOf = new Map(dump.getRows(TABLES.objectPools));
  const lootable = spawns.filter(({ objectId }) => objects.has(objectId));
  return new Map(
    [...Map.groupBy(lootable, ({ objectId }) => objectId)].map(([objectId, list]) => [
      objectId,
      list.map((spawn) => ({ ...roundPlace(spawn), respawnSeconds: spawn.respawnSeconds, poolId: poolOf.get(spawn.spawnId) ?? 0 })),
    ]),
  );
};

/** Lists the pools of the spawns, and the pools that those belong to. */
const listPools = (dump: Dump, objectSpawns: ReadonlyMap<number, readonly ClassicSpawn[]>): ReadonlyMap<number, ClassicPool> => {
  const parentOf = new Map(dump.getRows(TABLES.poolParents));
  const used = new Set<number>();
  for (const spawns of objectSpawns.values()) {
    for (const { poolId } of spawns) for (let id = poolId; id && !used.has(id); id = parentOf.get(id) ?? 0) used.add(id);
  }
  return new Map(dump.getRows(TABLES.poolLimits).filter(([poolId]) => used.has(poolId)).map(([poolId, limit]) => [poolId, { limit, parentId: parentOf.get(poolId) ?? 0 }]));
};

/** Lists what players click inside dungeons and raids that has no loot. */
const listFixtures = (dump: Dump, spawns: readonly ObjectSpawn[], objects: ReadonlyMap<number, ClassicObject>): ReadonlyMap<number, ClassicFixture> => {
  const nameOf = new Map(dump.getRows(TABLES.objects).filter(({ objectId, typeId }) => CLICKED_TYPES.has(typeId) && !objects.has(objectId)).map(({ objectId, name }) => [objectId, name]));
  const inside = spawns.filter(({ objectId, place }) => nameOf.has(objectId) && !CONTINENTS.has(place.mapId));
  return new Map([...Map.groupBy(inside, ({ objectId }) => objectId)].map(([objectId, list]) => [objectId, { name: nameOf.get(objectId) ?? '', places: list.map(roundPlace) }]));
};

export { listFixtures, listObjectSpawns, listObjects, listPools };
