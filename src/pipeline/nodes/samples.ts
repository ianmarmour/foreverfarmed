// A small made-up world, for the tests of the nodes.
import { measureScale, type ZoneBox } from '../../domain/zone.ts';
import type { NodeSite, NodeType } from '../../schema/gathering.ts';
import type { ClassicSpawn } from '../sources/classic.ts';
import type { ZoneArea } from './zone-maps.ts';

const FELWOOD = 361;
/** One percent of this map is 10 yards in both directions. */
const BOX: ZoneBox = [0, 0, 1000, 1000];

const createArea = (changes: Partial<ZoneArea> = {}): ZoneArea => ({ name: 'Felwood', pictureId: 1448, mapId: 1, box: BOX, scale: measureScale(BOX), ...changes });

const createType = (changes: Partial<NodeType> = {}): NodeType => ({ name: 'Dreamfoil', profession: 'herbalism', skill: 270, yields: [], respawnSeconds: 300, gathers: 1, ...changes });

const createSite = (x: number, y: number, nodeIds: readonly number[], height: number | null = null): NodeSite => ({ x, y, nodeIds, height });

/** A spawn at a place on the map in percent. */
const createSpawn = (x: number, y: number, changes: Partial<ClassicSpawn> = {}): ClassicSpawn => ({ mapId: 1, x: 1000 - y * 10, y: 1000 - x * 10, z: 0, respawnSeconds: 300, poolId: 0, ...changes });

export { FELWOOD, createArea, createSite, createSpawn, createType };
