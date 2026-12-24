// The 1.12 game keeps only some spawns of a node up at once. They are in pools, and each pool has a limit. A gathered node
// comes back somewhere else in its pool.
import { findMedian, sumBy } from '../../domain/statistics.ts';
import type { NodeType } from '../../schema/gathering.ts';
import type { ClassicSpawn, ClassicWorld } from '../sources/classic.ts';

/** The pools of the 1.12 game and how full they are. */
interface SpawnPools {
  readonly pools: ClassicWorld['pools'];
  /** The number of spawns in each pool. */
  readonly spawnCounts: ReadonlyMap<number, number>;
  /** The number of pools in each pool. */
  readonly childCounts: ReadonlyMap<number, number>;
}

/** Counts how often each number comes up, except for 0. */
const countIds = (ids: readonly number[]): ReadonlyMap<number, number> => {
  const counts = new Map<number, number>();
  for (const id of ids) if (id !== 0) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
};

const createSpawnPools = ({ objectSpawns, pools }: ClassicWorld): SpawnPools => ({
  pools,
  spawnCounts: countIds([...objectSpawns.values()].flat().map(({ poolId }) => poolId)),
  childCounts: countIds([...pools.values()].map(({ parentId }) => parentId)),
});

const getLimit = ({ pools }: SpawnPools, poolId: number): number => pools.get(poolId)?.limit ?? 0;
const getParent = ({ pools }: SpawnPools, poolId: number): number => pools.get(poolId)?.parentId ?? 0;

/** The pool that decides where a spawn comes back, which is the outermost with a limit, or 0 when none has one. */
const findLimitedPool = (spawnPools: SpawnPools, { poolId }: ClassicSpawn): number => {
  const parentId = getParent(spawnPools, poolId);
  if (getLimit(spawnPools, parentId) > 0) return parentId;
  return getLimit(spawnPools, poolId) > 0 ? poolId : 0;
};

/** How much of a pool with this many members can be up. */
const findPoolShare = (limit: number, members: number): number => (limit > 0 ? Math.min(1, limit / members) : 1);

/**
 * The share of these spawns that are up at once, or null when no pool limits them. The game left Black Lotus and some local
 * nodes without a limit, which says nothing about how many players find.
 */
const findShareUp = (spawnPools: SpawnPools, spawns: readonly ClassicSpawn[]): number | null => {
  if (!spawns.some((spawn) => findLimitedPool(spawnPools, spawn) !== 0)) return null;
  const { spawnCounts, childCounts } = spawnPools;
  const spawnsUp = sumBy(spawns, ({ poolId }) => {
    const parentId = getParent(spawnPools, poolId);
    return findPoolShare(getLimit(spawnPools, poolId), spawnCounts.get(poolId) ?? 1) * findPoolShare(getLimit(spawnPools, parentId), childCounts.get(parentId) ?? 1);
  });
  return spawnsUp / spawns.length;
};

/**
 * The share of each node that is up in the whole world. A node without a limit takes the share of another with its name, or
 * else what is typical.
 */
const listSharesUp = (spawnPools: SpawnPools, types: ReadonlyMap<number, NodeType>, { objectSpawns }: ClassicWorld): ReadonlyMap<number, number> => {
  const shares = [...types].map(([nodeId, { name }]) => ({ nodeId, name, share: findShareUp(spawnPools, objectSpawns.get(nodeId) ?? []) }));
  const typical = findMedian(shares.flatMap(({ share }) => share ?? [])) ?? 1;
  return new Map(shares.map(({ nodeId, name, share }) => [nodeId, share ?? shares.find((other) => other.name === name && other.share !== null)?.share ?? typical]));
};

/** The number of spawns in the pool that a typical spawn is in. */
const findTypicalPoolSize = (spawnPools: SpawnPools, { objectSpawns }: ClassicWorld): number => {
  const sizes = countIds([...objectSpawns.values()].flat().map((spawn) => findLimitedPool(spawnPools, spawn)));
  return findMedian([...sizes.values()].flatMap((size) => Array.from({ length: size }, () => size))) ?? 1;
};

export { createSpawnPools, findLimitedPool, findShareUp, findTypicalPoolSize, listSharesUp };
export type { SpawnPools };
