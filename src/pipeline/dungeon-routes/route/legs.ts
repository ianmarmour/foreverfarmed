// The quickest legs between all the places that a route may visit, with every pack still alive.
import type { FloorGrid } from '../floors/floor-grid.ts';
import { findPlace, findSquare } from '../floors/floor-search.ts';
import type { Layout } from './layout.ts';
import { type Sight, listWatchers } from '../packs/sight.ts';
import { type Travel, WALK_SPEED, findQuickest, traceWay } from '../floors/travel.ts';

/** Ground of a few yards across that a leg goes over. Two legs over the same patch go the same way. */
interface Patch {
  readonly id: number;
  /** The yards that the leg walks on it. */
  readonly yards: number;
}

/** The way from one stop to another. */
interface Leg {
  readonly walkSeconds: number;
  /** The packs that notice the group on it. */
  readonly packs: readonly number[];
  readonly patches: readonly Patch[];
}

/** The legs from each floor to each other one. A leg is missing when there is no way. */
interface LegTable {
  readonly legs: ReadonlyMap<number, ReadonlyMap<number, Leg>>;
  readonly patchCount: number;
}

/** Finds the number of a floor's patch. */
type FindPatch = (floor: number) => number;

/** How many squares a patch is wide, and yards high. */
const PATCH_SQUARES = 16;
const PATCH_HEIGHT = 6;

/** Creates a function for what a step costs apart from walking: the fights with the packs that notice the group only now. */
const createFightCost = (sight: Sight, fights: readonly number[], deadPacks: ReadonlySet<number>): ((from: number, to: number) => number) => {
  const { zones, watchers } = sight;
  const known = new Map<number, number>();
  return (from, to) => {
    const [zone, next] = [zones[from] ?? 0, zones[to] ?? 0];
    if (zone === next || next === 0) return 0;
    const key = zone * watchers.length + next;
    const cost = known.get(key);
    if (cost !== undefined) return cost;
    const before = watchers[zone] ?? [];
    let seconds = 0;
    for (const pack of watchers[next] ?? []) if (!deadPacks.has(pack) && !before.includes(pack)) seconds += fights[pack] ?? 0;
    known.set(key, seconds);
    return seconds;
  };
};

const createPatchFinder = (grid: FloorGrid): { readonly findPatch: FindPatch; readonly countPatches: () => number } => {
  const ids = new Map<string, number>();
  const findPatch = (floor: number): number => {
    const { row, column } = findSquare(grid, floor);
    const key = `${Math.floor(row / PATCH_SQUARES)},${Math.floor(column / PATCH_SQUARES)},${Math.round((grid.heights[floor] ?? 0) / PATCH_HEIGHT)}`;
    const id = ids.get(key) ?? ids.size;
    ids.set(key, id);
    return id;
  };
  return { findPatch, countPatches: () => ids.size };
};

/** Measures a leg from its last floor back to its first. */
const measureLeg = (grid: FloorGrid, sight: Sight, way: readonly number[], findPatch: FindPatch): Leg => {
  const last = way.at(-1) ?? 0;
  const packs = new Set(listWatchers(sight, last));
  const patches = new Map<number, number>();
  let yards = 0;
  let floor = last;
  let place = findPlace(grid, last);
  for (const previous of way.slice(0, -1).toReversed()) {
    const next = findPlace(grid, previous);
    const step = Math.hypot(place.x - next.x, place.y - next.y);
    const patch = findPatch(floor);
    yards += step;
    patches.set(patch, (patches.get(patch) ?? 0) + step);
    if (sight.zones[previous] !== sight.zones[floor]) for (const pack of listWatchers(sight, previous)) packs.add(pack);
    [floor, place] = [previous, next];
  }
  return { walkSeconds: yards / WALK_SPEED, packs: [...packs], patches: [...patches].map(([id, walked]) => ({ id, yards: walked })) };
};

/** Finds the legs between all of some floors. */
const createLegTable = ({ grid }: Layout, sight: Sight, fights: readonly number[], floors: readonly number[]): LegTable => {
  const { findPatch, countPatches } = createPatchFinder(grid);
  const findExtra = createFightCost(sight, fights, new Set());
  const measureLegs = (from: number, travel: Travel): ReadonlyMap<number, Leg> => {
    const reached = floors.filter((to) => travel.seconds[to] !== Infinity);
    return new Map(reached.map((to) => [to, measureLeg(grid, sight, traceWay(travel, from, to), findPatch)]));
  };
  const legs = new Map(floors.map((from) => [from, measureLegs(from, findQuickest(grid, { from, targets: floors, findExtra }))]));
  return { legs, patchCount: countPatches() };
};

export { createFightCost, createLegTable };
export type { Leg, LegTable };
