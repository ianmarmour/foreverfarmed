// What can be looted in a dungeon apart from its mobs: chests, things on the ground, plants, and veins.
import { sumBy } from '../../domain/statistics.ts';
import type { ItemUnits, LootableObject } from '../../schema/dungeon.ts';
import type { NodeType } from '../../schema/gathering.ts';
import type { GatheringLock } from '../gathering-lock.ts';
import { roundTo } from '../round.ts';
import type { ClassicObject, ClassicWorld } from '../sources/classic.ts';
import type { PooledObject } from './draft.ts';
import type { ObjectSpawn } from './places/spawn-file.ts';

/** What the objects are worked out from. */
interface ObjectSources {
  readonly world: ClassicWorld;
  readonly locks: ReadonlyMap<number, GatheringLock>;
  /** What plants and veins give today, by object ID. */
  readonly nodeTypes: ReadonlyMap<number, NodeType>;
}

/** The objects of a dungeon, the most common first, and where they are. */
interface DungeonObjects {
  readonly objects: readonly LootableObject[];
  readonly spawns: readonly ObjectSpawn[];
}

const CHEST_NAME = /chest|crate|box|coffer|cache|trunk|footlocker|lockbox|strongbox|barrel|sack|basket|stash|urn|reliquary|hoard/i;

/** What one opening gives, without quest items. A vein is mined until it is empty. */
const listLoot = (loot: ClassicObject['loot'], node: NodeType | undefined): readonly ItemUnits[] => {
  if (node) return node.yields.map(({ itemId, units }) => ({ itemId, units: roundTo(units * node.gathers, 3) }));
  return [...loot]
    .filter(([, { isForQuest }]) => !isForQuest)
    .map(([itemId, { count }]) => ({ itemId, units: roundTo(count, 3) }))
    .filter(({ units }) => units > 0);
};

const describeObject = (objectId: number, count: number, { world, locks, nodeTypes }: ObjectSources): LootableObject | null => {
  const object = world.objects.get(objectId);
  if (!object) return null;
  const lock = locks.get(object.lockId);
  const skill = lock?.skill ?? 0;
  const loot = listLoot(object.loot, skill > 0 ? nodeTypes.get(objectId) : undefined);
  if (loot.length === 0) return null;
  const otherKind = CHEST_NAME.test(object.name) ? 'chest' : 'groundLoot';
  const gatheredKind = lock?.profession === 'herbalism' ? 'herb' : 'ore';
  return { objectId, name: object.name, kind: skill > 0 ? gatheredKind : otherKind, skill, count: roundTo(count, 2), loot };
};

/** How much of each spawn is up on average. The spawns of a pool share its limit. */
const listShares = (placed: readonly PooledObject[], { pools }: ClassicWorld): readonly (readonly [object: PooledObject, share: number])[] => {
  const members = Map.groupBy(placed, ({ poolId }) => poolId);
  return placed.map((object) => {
    const limit = pools.get(object.poolId)?.limit ?? 0;
    return [object, limit > 0 ? Math.min(1, limit / (members.get(object.poolId)?.length ?? 1)) : 1];
  });
};

const listObjects = (placed: readonly PooledObject[], sources: ObjectSources): DungeonObjects => {
  const shares = listShares(placed, sources.world);
  const objects = [...Map.groupBy(shares, ([{ objectId }]) => objectId)]
    .flatMap(([objectId, spawns]) => describeObject(objectId, sumBy(spawns, ([, share]) => share), sources) ?? [])
    .toSorted((first, second) => second.count - first.count);
  const known = new Set(objects.map(({ objectId }) => objectId));
  const spawns = shares.filter(([{ objectId }]) => known.has(objectId)).map(([{ objectId, x, y, z }, share]) => ({ objectId, x, y, z, count: roundTo(share, 3) }));
  return { objects, spawns };
};

export { listObjects };
export type { DungeonObjects, ObjectSources };
