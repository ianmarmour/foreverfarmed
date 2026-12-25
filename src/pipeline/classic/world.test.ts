import { describe, expect, it } from 'vitest';
import { createTestDump } from '../testing/dump.ts';
import { createClassicWorld } from './world.ts';

const WOLF = 6;
const VEIN = 1610;
const DUNGEON = 43;

/** A line that gives an item every time. */
const createLoot = (entry: number, item: number) => ({ entry, item, ChanceOrQuestChance: 100, mincountOrRef: 1, maxcount: 1 });
const ALWAYS = { chance: 1, count: 1, isForQuest: false };

describe('createClassicWorld with creatures', () => {
  it('describes a creature', () => {
    const creature = {
      Entry: WOLF, MinLootGold: 10, MaxLootGold: 30, MinLevel: 5, MaxLevel: 6, MinLevelHealth: 90, MaxLevelHealth: 101, CreatureType: 1, Rank: 0,
      MinMeleeDmg: 10, MaxMeleeDmg: 14, MeleeAttackPower: 28, DamageMultiplier: 1, MeleeBaseAttackTime: 2000, LootId: 60, SkinningLootId: 61,
    };
    const { creatures } = createClassicWorld(createTestDump({ creatures: [creature], creatureLoot: [createLoot(60, 750)], skins: [createLoot(61, 2318)] }));
    expect(creatures.get(WOLF)).toEqual({
      coin: [10, 30], spawnCount: 0, respawnSeconds: null, spawnsUp: null, health: 96, gap: null, damagePerSecond: 8, level: 6, typeId: 1, rank: 0, isEventOnly: false,
      loot: new Map([[750, ALWAYS]]), skins: new Map([[2318, ALWAYS]]), mapId: null,
    });
  });

  it('lists the spawns inside dungeons with how they move', () => {
    const point = { id: WOLF, position_x: 1.26, position_y: 2, position_z: -3.04, MovementType: 1, spawndist: 5 };
    const { instanceSpawns } = createClassicWorld(createTestDump({ spawnPoints: [{ ...point, guid: 1, map: 1 }, { ...point, guid: 2, map: DUNGEON }] }));
    expect(instanceSpawns.get(WOLF)).toEqual([{ mapId: DUNGEON, x: 1.3, y: 2, z: -3, count: 1, roams: 5 }]);
  });
});

describe('createClassicWorld with objects and items', () => {
  it('describes a vein with its spawns and their pools', () => {
    const { objects, objectSpawns, pools } = createClassicWorld(
      createTestDump({
        objects: [{ entry: VEIN, type: 3, name: 'Incendicite Mineral Vein', data0: 38, data1: 70, data4: 0, data5: 2 }],
        objectLoot: [createLoot(70, 3340)],
        objectSpawns: [{ guid: 1, id: VEIN, map: 0, position_x: 5, spawntimesecsmin: 300 }, { guid: 2, id: VEIN, map: 0, spawntimesecsmin: 300 }],
        objectPools: [{ guid: 1, pool_entry: 4 }],
        poolParents: [{ pool_id: 4, mother_pool: 9 }],
        poolLimits: [{ entry: 4, max_limit: 1 }, { entry: 9, max_limit: 3 }, { entry: 10, max_limit: 1 }],
      }),
    );
    expect(objects.get(VEIN)).toEqual({ name: 'Incendicite Mineral Vein', loot: new Map([[3340, ALWAYS]]), lockId: 38, spawnCount: 2, uses: [1, 2] });
    expect(objectSpawns.get(VEIN)?.map(({ x, respawnSeconds, poolId }) => [x, respawnSeconds, poolId])).toEqual([[5, 300, 4], [0, 300, 0]]);
    expect(pools).toEqual(new Map([[4, { limit: 1, parentId: 9 }], [9, { limit: 3, parentId: 0 }]]));
  });

  it('lists what a quest has players click inside dungeons', () => {
    const { objects, fixtures } = createClassicWorld(
      createTestDump({
        objects: [{ entry: 1, type: 10, name: 'Altar' }, { entry: 2, type: 5, name: 'Chair' }],
        objectSpawns: [{ guid: 1, id: 1, map: DUNGEON }, { guid: 2, id: 1, map: 0 }, { guid: 3, id: 2, map: DUNGEON }],
      }),
    );
    expect(objects.size).toBe(0);
    expect(fixtures).toEqual(new Map([[1, { name: 'Altar', places: [{ mapId: DUNGEON, x: 0, y: 0, z: 0 }] }]]));
  });

  it('lists the items with what professions make and what vendors always have', () => {
    const { items, craftedItemIds, vendorItemIds } = createClassicWorld(
      createTestDump({
        items: [{ entry: 5, name: 'Linen Bandage', SellPrice: 10, bonding: 1, class: 7, subclass: 5, Quality: 1, stackable: 20 }],
        spells: [{ Reagent1: 2589, Effect2: 24, EffectItemType2: 9 }, { Reagent1: 2589, Effect1: 24, EffectItemType1: 5 }, { Effect1: 24, EffectItemType1: 6 }, { Reagent1: 1, Effect1: 3, EffectItemType1: 7 }],
        vendorItems: [{ item: 9, maxcount: 0 }, { item: 8, maxcount: 2 }],
        vendorListItems: [{ item: 4, maxcount: 0 }],
      }),
    );
    expect(items.get(5)).toEqual({ name: 'Linen Bandage', vendorPrice: 10, binding: 1, classId: 7, subclassId: 5, quality: 1, stackSize: 20 });
    expect([...craftedItemIds]).toEqual([5, 9]);
    expect([...vendorItemIds]).toEqual([4, 9]);
  });
});
