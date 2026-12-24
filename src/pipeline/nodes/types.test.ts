import { describe, expect, it } from 'vitest';
import { createObject, createWorld } from '../testing/sources.ts';
import type { Row } from '../table.ts';
import { createSpawn } from './samples.ts';
import { listNodeTypes } from './types.ts';

const locks: readonly Row[] = [
  { ID: '29', Type_0: '1', _Index_0: '9', Type_1: '2', _Index_1: '2', Skill_1: '270' },
  { ID: '30', Type_0: '2', _Index_0: '3', Skill_0: '275' },
  { ID: '31', Type_0: '2', _Index_0: '2', Skill_0: '0' },
  { ID: '32', Type_0: '2', _Index_0: '1', Skill_0: '100' },
];

describe('listNodeTypes', () => {
  const objects = new Map([
    [1, createObject({ name: 'Old Name', loot: new Map([[7, { chance: 0.25, count: 0.5, isForQuest: false }], [8, { chance: 1, count: 2, isForQuest: false }], [9, { chance: 0, count: 0, isForQuest: false }]]) })],
    [2, createObject({ name: 'Rich Thorium Vein', lockId: 30, uses: [2, 5] })],
    [3, createObject({ name: 'Serpentbloom', lockId: 31 })],
    [4, createObject({ name: 'Locked Chest', lockId: 32 })],
  ]);
  const objectSpawns = new Map([[1, [createSpawn(1, 1, { respawnSeconds: 600 }), createSpawn(2, 2, { respawnSeconds: 900 }), createSpawn(3, 3, { respawnSeconds: 100 })]]]);
  const types = listNodeTypes({ world: createWorld({ objects, objectSpawns }), locks, objects: new Map([[1, { name: 'New Name', spawns: new Map() }]]), recorded: new Map(), gathers: [] });

  it('takes the plants and veins, and leaves out quest objects and chests', () => {
    expect([...types.keys()]).toEqual([1, 2, -4401, -4402, -4201]);
  });

  it('describes a plant', () => {
    expect(types.get(1)).toMatchObject({ name: 'New Name', profession: 'herbalism', skill: 270, respawnSeconds: 600, gathers: 1 });
    expect(types.get(1)?.yields.map(({ itemId, chance }) => [itemId, chance])).toEqual([[8, 100], [7, 25]]);
  });

  it('gives a new vein the swings of the best old one', () => {
    expect(types.get(2)).toMatchObject({ profession: 'mining', gathers: 3.5, respawnSeconds: 300 });
    expect(types.get(-4201)).toMatchObject({ name: 'Heavy Thorium Vein', gathers: 3.5 });
  });
});
