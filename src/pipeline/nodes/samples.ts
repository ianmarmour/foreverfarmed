// A small made-up world, for the tests of the nodes.
import { measureScale, type ZoneBox } from '../../domain/zone.ts';
import type { NodeSite, NodeType } from '../../schema/gathering.ts';
import type { ClassicObject, ClassicSpawn, ClassicWorld } from '../sources/classic.ts';
import type { RecordedLoot, WowheadRecord } from '../sources/wowhead.ts';
import type { ZoneArea } from './zone-maps.ts';

const FELWOOD = 361;
/** One percent of this map is 10 yards in both directions. */
const BOX: ZoneBox = [0, 0, 1000, 1000];

const createArea = (changes: Partial<ZoneArea> = {}): ZoneArea => ({ name: 'Felwood', pictureId: 1448, mapId: 1, box: BOX, scale: measureScale(BOX), ...changes });

const createType = (changes: Partial<NodeType> = {}): NodeType => ({ name: 'Dreamfoil', profession: 'herbalism', skill: 270, yields: [], respawnSeconds: 300, gathers: 1, ...changes });

const createSite = (x: number, y: number, nodeIds: readonly number[], height: number | null = null): NodeSite => ({ x, y, nodeIds, height });

/** A spawn at a place on the map in percent. */
const createSpawn = (x: number, y: number, changes: Partial<ClassicSpawn> = {}): ClassicSpawn => ({ mapId: 1, x: 1000 - y * 10, y: 1000 - x * 10, z: 0, respawnSeconds: 300, poolId: 0, ...changes });

const createObject = (changes: Partial<ClassicObject> = {}): ClassicObject => ({ name: 'Dreamfoil', loot: new Map(), lockId: 29, spawnCount: 1, uses: [1, 1], ...changes });

const createWorld = (changes: Partial<ClassicWorld> = {}): ClassicWorld => ({ creatures: new Map(), objects: new Map(), objectSpawns: new Map(), pools: new Map(), ...changes });

/** A page of Wowhead with how many of `total` gathers gave each item. */
const createRecord = (name: string, total: number, drops: Readonly<Record<number, readonly [seen: number, average: number, most: number]>>): WowheadRecord => {
  const loot: RecordedLoot = { total, drops: new Map(Object.entries(drops).map(([itemId, [seen, average, most]]) => [Number(itemId), { seen, average, most }])) };
  return { name, day: '2026-12-24', rank: null, levels: null, coin: null, loot, skins: null, pins: new Map() };
};

export { FELWOOD, createArea, createObject, createRecord, createSite, createSpawn, createType, createWorld };
