import { describe, expect, it } from 'vitest';
import { createObject, createWorld } from '../testing/sources.ts';
import { measureLevels } from './levels.ts';
import { listObjects } from './objects.ts';
import { createMob } from '../../../tst/samples.ts';

const CHEST = 1;
const HERB = 2;
const BOOK = 3;
const EMPTY = 4;
const drop = { chance: 1, count: 2, isForQuest: false };
const world = createWorld({
  objects: new Map([
    [CHEST, createObject({ name: 'Battered Chest', lockId: 0, loot: new Map([[10, drop], [11, { ...drop, isForQuest: true }]]) })],
    [HERB, createObject({ name: 'Gromsblood', lockId: 29, loot: new Map([[12, drop]]) })],
    [BOOK, createObject({ name: 'Old Book', lockId: 0, loot: new Map([[13, drop]]) })],
    [EMPTY, createObject({ name: 'Empty Crate', lockId: 0 })],
  ]),
  pools: new Map([[7, { limit: 1, parentId: 0 }]]),
});
const nodeTypes = new Map([[HERB, { name: 'Gromsblood', profession: 'herbalism', skill: 250, yields: [{ itemId: 12, chance: 100, units: 4, amounts: null }], respawnSeconds: 300, gathers: 1.5 } as const]]);
const sources = { world, locks: new Map([[29, { profession: 'herbalism', skill: 250 } as const]]), nodeTypes };
const place = (objectId: number, poolId = 0) => ({ objectId, poolId, x: 1, y: 2, z: 3 });

describe('listObjects', () => {
  const { objects, spawns } = listObjects([place(CHEST, 7), place(CHEST, 7), place(HERB), place(HERB), place(BOOK), place(EMPTY), place(99)], sources);

  it('names what each object is and gives, the most common first', () => {
    expect(objects).toEqual([
      { objectId: HERB, name: 'Gromsblood', kind: 'herb', skill: 250, count: 2, loot: [{ itemId: 12, units: 6 }] },
      { objectId: CHEST, name: 'Battered Chest', kind: 'chest', skill: 0, count: 1, loot: [{ itemId: 10, units: 2 }] },
      { objectId: BOOK, name: 'Old Book', kind: 'groundLoot', skill: 0, count: 1, loot: [{ itemId: 13, units: 2 }] },
    ]);
  });

  it('counts the spawns of a pool in part, and leaves out objects with nothing in them', () => {
    expect(spawns.map(({ objectId, count }) => [objectId, count])).toEqual([[CHEST, 0.5], [CHEST, 0.5], [HERB, 1], [HERB, 1], [BOOK, 1]]);
  });
});

describe('measureLevels', () => {
  const count = (low: number, high: number, kills: number) => ({ mob: createMob({ levels: { low, high } }), count: kills });

  it('leaves out a tenth of the kills at either end', () => {
    expect(measureLevels([count(1, 1, 1), count(55, 57, 10), count(58, 60, 9), count(63, 63, 1)])).toEqual({ low: 55, high: 60 });
  });

  it('ignores mobs without a level', () => {
    expect(measureLevels([count(0, 0, 5)])).toEqual({ low: 0, high: 0 });
  });
});
