import { describe, expect, it } from 'vitest';
import { createWorld } from '../testing/sources.ts';
import { createSpawn, createType } from './samples.ts';
import { createSpawnPools, findLimitedPool, findShareUp, findTypicalPoolSize, listSharesUp } from './spawn-pools.ts';

const createSpawns = (count: number, poolId: number) => Array.from({ length: count }, () => createSpawn(1, 1, { poolId }));

/** Pool 1 keeps 1 of its 4 spawns up. Pools 2 and 3 have no limit, but only one of them is up. Pool 5 has no limit at all. */
const world = createWorld({
  objectSpawns: new Map([[10, createSpawns(4, 1)], [20, [...createSpawns(2, 2), ...createSpawns(2, 3)]], [30, createSpawns(2, 5)], [40, createSpawns(3, 0)]]),
  pools: new Map([[1, { limit: 1, parentId: 0 }], [2, { limit: 0, parentId: 4 }], [3, { limit: 0, parentId: 4 }], [4, { limit: 1, parentId: 0 }], [5, { limit: 0, parentId: 0 }]]),
});
const spawnPools = createSpawnPools(world);

describe('findShareUp', () => {
  it('divides the limit of a pool by its spawns', () => {
    expect(findShareUp(spawnPools, createSpawns(4, 1))).toBe(0.25);
  });

  it('divides the limit of an outer pool by its pools', () => {
    expect(findShareUp(spawnPools, createSpawns(2, 2))).toBe(0.5);
  });

  it('counts a spawn without a pool as always up', () => {
    expect(findShareUp(spawnPools, [...createSpawns(1, 1), ...createSpawns(1, 0)])).toBe(0.625);
  });

  it('gives null when nothing has a limit', () => {
    expect(findShareUp(spawnPools, createSpawns(2, 5))).toBeNull();
    expect(findShareUp(spawnPools, [])).toBeNull();
  });
});

describe('findLimitedPool', () => {
  it('prefers the outer pool', () => {
    expect([1, 2, 5, 0].map((poolId) => findLimitedPool(spawnPools, createSpawn(1, 1, { poolId })))).toEqual([1, 4, 0, 0]);
  });
});

describe('listSharesUp', () => {
  it('fills in unknown shares by name, and then with what is typical', () => {
    const types = new Map([
      [10, createType({ name: 'Gold Vein' })],
      [20, createType({ name: 'Tin Vein' })],
      [30, createType({ name: 'Gold Vein' })],
      [40, createType({ name: 'Black Lotus' })],
    ]);
    expect(listSharesUp(spawnPools, types, world)).toEqual(new Map([[10, 0.25], [20, 0.5], [30, 0.25], [40, 0.5]]));
  });
});

describe('findTypicalPoolSize', () => {
  it('gives the size that a typical spawn sees', () => {
    expect(findTypicalPoolSize(spawnPools, world)).toBe(4);
  });
});
