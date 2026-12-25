// Builds small dungeons out of a few floors and walls, for tests.
import type { Box } from '../client/models.ts';
import type { Area } from '../client/tiles.ts';
import type { PlannedMob, RoutePlan } from '../dungeon-routes/plan.ts';
import type { MobSpawn } from '../dungeons/places/spawn-file.ts';

/** A place on the map of a dungeon, without its height. */
type Corner = readonly [x: number, y: number];

const createArea = (south: number, east: number, north: number, west: number): Area => ({ south, east, north, west });

/** A box with room for a dungeon of 100 yards around the middle of the world. */
const TEST_BOX: Box = { south: -100, east: -100, bottom: -50, north: 100, west: 100, top: 50 };

/** A level floor. */
const createFloor = ({ south, east, north, west }: Area, height = 0): Float32Array =>
  Float32Array.from([south, east, height, north, east, height, north, west, height, south, east, height, north, west, height, south, west, height]);

/** A wall that is five yards high. */
const createWall = ([x, y]: Corner, [toX, toY]: Corner, bottom = 0): Float32Array =>
  Float32Array.from([x, y, bottom, toX, toY, bottom, toX, toY, bottom + 5, x, y, bottom, toX, toY, bottom + 5, x, y, bottom + 5]);

const createSpawn = (mobId: number, x: number, y: number, changes: Partial<MobSpawn> = {}): MobSpawn => ({ mobId, x, y, z: 0, count: 1, roams: null, ...changes });

const createPlannedMob = (changes: Partial<PlannedMob> = {}): PlannedMob => ({
  level: 20,
  health: 1200,
  isCalm: false,
  isWeak: false,
  role: 'trash',
  afterId: null,
  usualKills: 0,
  ...changes,
});

/** A plan for a group of level 20 that starts at the middle of the world. */
const createPlan = (mobs: Readonly<Record<number, Partial<PlannedMob>>>, changes: Partial<RoutePlan> = {}): RoutePlan => ({
  door: { x: 0, y: 0, z: 0 },
  closedDoors: [],
  jumps: [],
  spawns: [],
  scripted: [],
  questPlaces: [],
  gates: [],
  level: 20,
  mobs: new Map(Object.entries(mobs).map(([mobId, mob]) => [Number(mobId), createPlannedMob(mob)])),
  ...changes,
});

export { TEST_BOX, createArea, createFloor, createPlan, createPlannedMob, createSpawn, createWall };
