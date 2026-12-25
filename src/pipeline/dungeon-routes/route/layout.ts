// Puts everything of a route's plan onto the floors of its dungeon.
import type { Box } from '../../client/models.ts';
import type { MobSpawn, Place } from '../../dungeons/places/spawn-file.ts';
import { type FloorGrid, createFloorGrid } from '../floors/floor-grid.ts';
import { findFloor, findReachable, markWalkable } from '../floors/floor-search.ts';
import { addJump, addJumpsTo, closeDoor } from '../floors/ledges.ts';
import { type RoutePlan, getMob } from '../plan.ts';

/** A spawn and the floor that it stands on. */
interface StandingSpawn {
  readonly spawn: MobSpawn;
  readonly floor: number;
}

/** A dungeon that can be walked through. */
interface Layout {
  readonly grid: FloorGrid;
  /** The floor behind the entrance. */
  readonly door: number;
  /** Marks the floors that can be reached from the entrance. */
  readonly reachable: Uint8Array;
  readonly spawns: readonly StandingSpawn[];
  readonly scripted: readonly StandingSpawn[];
  /** The spawns that no way leads to. */
  readonly lost: readonly MobSpawn[];
}

/** Yards of the dungeon around the spawns that are read, and yards below them. */
const MARGIN = 60;
const MARGIN_BELOW = 40;
/** Yards from the entrance, and from a spawn, to its floor. */
const DOOR_REACH = 6;
const SPAWN_REACH = 4;
/** A mob that flies has its floor at most this many yards below. */
const DEEPEST_BELOW = 40;

/** Finds the part of the world that a route needs. */
const findPlanBox = ({ door, spawns, scripted }: RoutePlan): Box => {
  const places = [door, ...spawns, ...scripted];
  const findEnd = (measure: (place: Place) => number): number => places.reduce((most, place) => Math.max(most, measure(place)), -Infinity);
  return {
    south: -findEnd(({ x }) => -x) - MARGIN,
    east: -findEnd(({ y }) => -y) - MARGIN,
    bottom: -findEnd(({ z }) => -z) - MARGIN_BELOW,
    north: findEnd(({ x }) => x) + MARGIN,
    west: findEnd(({ y }) => y) + MARGIN,
    top: findEnd(({ z }) => z) + MARGIN,
  };
};

const findStandingFloor = (grid: FloorGrid, place: Place, among?: Uint8Array): number | null => {
  for (let below = 0; below <= DEEPEST_BELOW; below += SPAWN_REACH) {
    const floor = findFloor(grid, { ...place, z: place.z - below }, SPAWN_REACH, among);
    if (floor !== null) return floor;
  }
  return null;
};

/**
 * Adds jumps to what the group needs on floors that no walk leads to, such as the upper level of the Wailing Caverns, or out
 * of, such as the pit of a boss in Dire Maul. Returns what can be reached.
 */
const openWays = (grid: FloorGrid, door: number, plan: RoutePlan): Uint8Array => {
  const gated = new Set(plan.gates.flatMap(({ spawns }) => spawns));
  const joined = new Uint8Array(grid.squares.length);
  let reachable = findReachable(grid, door);
  markWalkable(grid, door, joined);
  for (const spawn of [...plan.spawns, ...plan.scripted]) {
    if (getMob(plan, spawn.mobId).role !== 'goal' && !gated.has(spawn)) continue;
    const floor = findStandingFloor(grid, spawn, reachable) ?? findStandingFloor(grid, spawn);
    if (floor === null || joined[floor] === 1) continue;
    markWalkable(grid, floor, joined);
    if (addJumpsTo(grid, door, floor)) reachable = findReachable(grid, door);
  }
  return reachable;
};

const createLayout = (plan: RoutePlan, solids: readonly Float32Array[]): Layout => {
  const grid = createFloorGrid(solids, findPlanBox(plan));
  for (const door of plan.closedDoors) closeDoor(grid, door);
  for (const jump of plan.jumps) addJump(grid, jump);
  const door = findFloor(grid, plan.door, DOOR_REACH);
  if (door === null) throw new Error('There is no floor at the entrance.');
  const reachable = openWays(grid, door, plan);
  const lost: MobSpawn[] = [];
  const stand = (spawn: MobSpawn): readonly StandingSpawn[] => {
    const floor = findStandingFloor(grid, spawn, reachable);
    if (floor === null) lost.push(spawn);
    return floor === null ? [] : [{ spawn, floor }];
  };
  return { grid, door, reachable, spawns: plan.spawns.flatMap(stand), scripted: plan.scripted.flatMap(stand), lost };
};

export { createLayout, findPlanBox };
export type { Layout, StandingSpawn };
