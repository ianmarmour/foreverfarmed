// The tables of the CMaNGOS database that the 1.12 facts come from.
import { z } from 'zod';
import type { ClassicItem } from '../sources/classic.ts';
import { type DumpTable, createDumpTable } from './dump.ts';

/** A place in world yards. */
interface Place {
  readonly mapId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A spot where a creature comes back after its death. */
interface SpawnPoint {
  readonly pointId: number;
  /** The creature that stands there, or 0 when the point picks one of several. */
  readonly creatureId: number;
  readonly place: Place;
  readonly respawnSeconds: readonly [least: number, most: number];
  /** How many yards it wanders, when it wanders. */
  readonly wanderYards: number;
  /** How it moves: 0 for not at all, 1 for wandering, and 2 for a path. */
  readonly movementId: number;
}

interface CreatureKind {
  readonly creatureId: number;
  readonly coin: readonly [number, number];
  readonly levels: readonly [number, number];
  readonly health: readonly [number, number];
  readonly typeId: number;
  readonly rank: number;
  readonly melee: { readonly damage: readonly [number, number]; readonly attackPower: number; readonly multiplier: number; readonly swingSeconds: number };
  readonly lootId: number;
  readonly skinsId: number;
}

/** One line of a loot table. */
interface LootLine {
  readonly tableId: number;
  readonly itemId: number;
  /** Its chance, or 0 for an even share of what the others in its group leave. */
  readonly percent: number;
  readonly isForQuest: boolean;
  /** Lines of one group give a single item together. Lines of group 0 each roll on their own. */
  readonly groupId: number;
  readonly least: number;
  readonly most: number;
  /** Another table that it stands for, which is rolled `most` times. */
  readonly referenceId: number | null;
}

interface SpawnGroup {
  readonly groupId: number;
  readonly isForCreatures: boolean;
  /** The most of its points that are up at once, or 0 for all of them. */
  readonly limit: number;
}

/** A creature that can stand at the points of a group. */
interface GroupMember {
  readonly groupId: number;
  readonly creatureId: number;
  readonly least: number;
  /** The most that a group has of it, or 0 for no limit. */
  readonly most: number;
  /** Its chance, or 0 for an even share of what the others leave. */
  readonly percent: number;
}

/** One corner of a path. */
interface PathCorner {
  /** The spawn point, the creature, or the path that it belongs to. */
  readonly ownerId: number;
  /** A creature's own path has the number 0. The others are for scripts. */
  readonly pathId: number;
  readonly order: number;
  readonly corner: readonly [x: number, y: number, z: number];
}

interface ObjectSpawn {
  readonly spawnId: number;
  readonly objectId: number;
  readonly place: Place;
  readonly respawnSeconds: number;
}

interface ObjectKind {
  readonly objectId: number;
  readonly typeId: number;
  readonly name: string;
  /** What these mean depends on the type. */
  readonly data: { readonly lockId: number; readonly lootId: number; readonly leastUses: number; readonly mostUses: number };
}

/** A pair of numbers, such as a spawn and the pool that it belongs to. */
type Link = readonly [from: number, to: number];

const count = z.number();
const place = { map: count, position_x: count, position_y: count, position_z: count };
const corner = { Point: count, PositionX: count, PositionY: count, PositionZ: count };

const readPlace = (row: { map: number; position_x: number; position_y: number; position_z: number }): Place => ({ mapId: row.map, x: row.position_x, y: row.position_y, z: row.position_z });
const readCorner = (row: { Point: number; PositionX: number; PositionY: number; PositionZ: number }): Pick<PathCorner, 'order' | 'corner'> => ({
  order: row.Point,
  corner: [row.PositionX, row.PositionY, row.PositionZ],
});

const createLinkTable = (name: string, from: string, to: string): DumpTable<Link> => createDumpTable(name, { [from]: count, [to]: count }, (row): Link => [row[from] ?? 0, row[to] ?? 0]);

const createLootTable = (name: string): DumpTable<LootLine> =>
  createDumpTable(name, { entry: count, item: count, ChanceOrQuestChance: count, groupid: count, mincountOrRef: count, maxcount: count }, (row) => ({
    tableId: row.entry,
    itemId: row.item,
    percent: Math.abs(row.ChanceOrQuestChance),
    isForQuest: row.ChanceOrQuestChance < 0,
    groupId: row.groupid,
    least: row.mincountOrRef,
    most: row.maxcount,
    referenceId: row.mincountOrRef < 0 ? -row.mincountOrRef : null,
  }));

const itemTable = createDumpTable(
  'item_template',
  { entry: count, SellPrice: count, bonding: count, class: count, subclass: count, Quality: count, stackable: count, name: z.string() },
  (row): readonly [number, ClassicItem] => [
    row.entry,
    { name: row.name, vendorPrice: row.SellPrice, binding: row.bonding, classId: row.class, subclassId: row.subclass, quality: row.Quality, stackSize: row.stackable },
  ],
);

const spawnPointTable = createDumpTable(
  'creature',
  { guid: count, id: count, ...place, spawntimesecsmin: count, spawntimesecsmax: count, spawndist: count, MovementType: count },
  (row): SpawnPoint => ({
    pointId: row.guid,
    creatureId: row.id,
    place: readPlace(row),
    respawnSeconds: [row.spawntimesecsmin, row.spawntimesecsmax],
    wanderYards: row.spawndist,
    movementId: row.MovementType,
  }),
);

const creatureColumns = {
  Entry: count, MinLootGold: count, MaxLootGold: count, MinLevel: count, MaxLevel: count, MinLevelHealth: count, MaxLevelHealth: count, CreatureType: count, Rank: count,
  MinMeleeDmg: count, MaxMeleeDmg: count, MeleeAttackPower: count, DamageMultiplier: count, MeleeBaseAttackTime: count, LootId: count, SkinningLootId: count,
};
const creatureTable = createDumpTable('creature_template', creatureColumns, (row): CreatureKind => ({
  creatureId: row.Entry,
  coin: [row.MinLootGold, row.MaxLootGold],
  levels: [row.MinLevel, row.MaxLevel],
  health: [row.MinLevelHealth, row.MaxLevelHealth],
  typeId: row.CreatureType,
  rank: row.Rank,
  melee: { damage: [row.MinMeleeDmg, row.MaxMeleeDmg], attackPower: row.MeleeAttackPower, multiplier: row.DamageMultiplier, swingSeconds: row.MeleeBaseAttackTime / 1000 },
  lootId: row.LootId,
  skinsId: row.SkinningLootId,
}));

const spawnGroupTable = createDumpTable('spawn_group', { Id: count, Type: count, MaxCount: count }, (row): SpawnGroup => ({ groupId: row.Id, isForCreatures: row.Type === 0, limit: row.MaxCount }));
const groupMemberTable = createDumpTable(
  'spawn_group_entry',
  { Id: count, Entry: count, MinCount: count, MaxCount: count, Chance: count },
  (row): GroupMember => ({ groupId: row.Id, creatureId: row.Entry, least: row.MinCount, most: row.MaxCount, percent: row.Chance }),
);
const formationTable = createDumpTable('spawn_group_formation', { Id: count, PathId: count, MovementType: count }, (row) => ({ groupId: row.Id, pathId: row.PathId, movementId: row.MovementType }));

const pointPathTable = createDumpTable('creature_movement', { Id: count, ...corner }, (row): PathCorner => ({ ownerId: row.Id, pathId: 0, ...readCorner(row) }));
const creaturePathTable = createDumpTable('creature_movement_template', { Entry: count, PathId: count, ...corner }, (row): PathCorner => ({ ownerId: row.Entry, pathId: row.PathId, ...readCorner(row) }));
const sharedPathTable = createDumpTable('waypoint_path', { PathId: count, ...corner }, (row): PathCorner => ({ ownerId: row.PathId, pathId: 0, ...readCorner(row) }));
const leaderTable = createDumpTable('creature_linking', { guid: count, master_guid: count, flag: count }, (row) => ({ pointId: row.guid, leaderId: row.master_guid, flags: row.flag }));

const objectSpawnTable = createDumpTable(
  'gameobject',
  { guid: count, id: count, ...place, spawntimesecsmin: count },
  (row): ObjectSpawn => ({ spawnId: row.guid, objectId: row.id, place: readPlace(row), respawnSeconds: row.spawntimesecsmin }),
);
const objectTable = createDumpTable(
  'gameobject_template',
  { entry: count, type: count, name: z.string(), data0: count, data1: count, data4: count, data5: count },
  (row): ObjectKind => ({ objectId: row.entry, typeId: row.type, name: row.name, data: { lockId: row.data0, lootId: row.data1, leastUses: row.data4, mostUses: row.data5 } }),
);

const spellTable = createDumpTable(
  'spell_template',
  { Reagent1: count, Effect1: count, Effect2: count, Effect3: count, EffectItemType1: count, EffectItemType2: count, EffectItemType3: count },
  (row) => ({ reagentId: row.Reagent1, effectIds: [row.Effect1, row.Effect2, row.Effect3], itemIds: [row.EffectItemType1, row.EffectItemType2, row.EffectItemType3] }),
);

/** Each table by what it holds. */
const TABLES = {
  items: itemTable,
  creatures: creatureTable,
  spawnPoints: spawnPointTable,
  /** The creatures that a spawn point picks one of. */
  pointCreatures: createLinkTable('creature_spawn_entry', 'guid', 'entry'),
  groups: spawnGroupTable,
  groupMembers: groupMemberTable,
  groupPoints: createLinkTable('spawn_group_spawn', 'Guid', 'Id'),
  formations: formationTable,
  pointPaths: pointPathTable,
  creaturePaths: creaturePathTable,
  sharedPaths: sharedPathTable,
  leaders: leaderTable,
  /** The spawn points that belong to a world event. */
  eventPoints: createLinkTable('game_event_creature', 'guid', 'event'),
  poolLimits: createLinkTable('pool_template', 'entry', 'max_limit'),
  poolParents: createLinkTable('pool_pool', 'pool_id', 'mother_pool'),
  pointPools: createLinkTable('pool_creature', 'guid', 'pool_entry'),
  creaturePools: createLinkTable('pool_creature_template', 'id', 'pool_entry'),
  objectPools: createLinkTable('pool_gameobject', 'guid', 'pool_entry'),
  objects: objectTable,
  objectSpawns: objectSpawnTable,
  spells: spellTable,
  /** What each vendor sells, and how many of it are in stock, which is 0 for an endless stock. */
  vendorItems: createLinkTable('npc_vendor', 'item', 'maxcount'),
  vendorListItems: createLinkTable('npc_vendor_template', 'item', 'maxcount'),
  creatureLoot: createLootTable('creature_loot_template'),
  skins: createLootTable('skinning_loot_template'),
  objectLoot: createLootTable('gameobject_loot_template'),
  fishing: createLootTable('fishing_loot_template'),
  sharedLoot: createLootTable('reference_loot_template'),
};

export { TABLES };
export type { CreatureKind, GroupMember, Link, LootLine, ObjectKind, ObjectSpawn, PathCorner, Place, SpawnGroup, SpawnPoint };
