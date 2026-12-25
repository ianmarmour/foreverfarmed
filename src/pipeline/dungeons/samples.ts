// Small made-up mobs, for the tests of the dungeons.
import type { InstanceSpawn } from '../sources/classic.ts';
import type { MobSpawn } from './places/spawn-file.ts';

const createMobSpawn = (mobId: number, x: number, changes: Partial<MobSpawn> = {}): MobSpawn => ({ mobId, x, y: 0, z: 0, count: 1, roams: null, ...changes });

const createInstanceSpawn = (mapId: number, x: number, changes: Partial<InstanceSpawn> = {}): InstanceSpawn => ({ mapId, x, y: 0, z: 0, count: 1, roams: null, ...changes });

export { createInstanceSpawn, createMobSpawn };
