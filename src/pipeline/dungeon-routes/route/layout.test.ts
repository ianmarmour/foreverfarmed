import { describe, expect, it } from 'vitest';
import type { Area } from '../../client/tiles.ts';
import { createArea, createFloor, createPlan, createSpawn } from '../../testing/dungeon.ts';
import { findPlace } from '../floors/floor-search.ts';
import { createLayout, findPlanBox } from './layout.ts';

const [BOSS, TRASH, KEEPER] = [1, 2, 3];
const MOBS = { [BOSS]: { role: 'goal' }, [TRASH]: {}, [KEEPER]: {} } as const;
const HALL: Area = createArea(-5, -5, 20, 5);
/** A room behind a gap that is too wide to walk over. */
const FAR_ROOM: Area = createArea(24, -5, 50, 5);

describe('findPlanBox', () => {
  it('reaches around everything in the plan', () => {
    const plan = createPlan(MOBS, { spawns: [createSpawn(TRASH, 100, -20, { z: 30 })], scripted: [createSpawn(TRASH, -10, 40)] });
    expect(findPlanBox(plan)).toEqual({ south: -70, east: -80, bottom: -40, north: 160, west: 100, top: 90 });
  });
});

describe('createLayout', () => {
  it('lets a flying mob stand on the floor below it', () => {
    const flying = createSpawn(TRASH, 10, 0, { z: 13 });
    const { grid, spawns } = createLayout(createPlan(MOBS, { spawns: [flying] }), [createFloor(HALL)]);
    expect(spawns.map(({ spawn, floor }) => [spawn, findPlace(grid, floor).z])).toEqual([[flying, 0]]);
  });

  it('jumps to a boss and to what opens the way to it, but not to other mobs', () => {
    const [boss, trash, keeper] = [createSpawn(BOSS, 40, 0), createSpawn(TRASH, 45, 0), createSpawn(KEEPER, 30, 0)];
    const solids = [createFloor(HALL), createFloor(FAR_ROOM)];
    const layOut = (changes: Parameters<typeof createPlan>[1]) => createLayout(createPlan(MOBS, changes), solids);
    expect(layOut({ spawns: [boss, trash] }).lost).toEqual([]);
    expect(layOut({ spawns: [trash] }).lost).toEqual([trash]);
    expect(layOut({ spawns: [trash, keeper], gates: [{ bossId: BOSS, needed: null, spawns: [keeper] }] }).lost).toEqual([]);
  });

  it('knows which doors are closed', () => {
    const boss = createSpawn(TRASH, 18, 0);
    const closedDoors = [{ place: { x: 12, y: 0, z: 0 }, yards: 6 }];
    expect(createLayout(createPlan(MOBS, { spawns: [boss], closedDoors }), [createFloor(HALL)]).lost).toEqual([boss]);
  });

  it('needs a floor at the entrance', () => {
    expect(() => createLayout(createPlan(MOBS), [createFloor(FAR_ROOM)])).toThrow('There is no floor at the entrance.');
  });
});
