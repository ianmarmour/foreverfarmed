// The way of a group that clears a dungeon fast. It is the quickest one through every boss that groups go for: walking, and
// fighting each pack that notices them on it. What can be walked around stays alive, unless groups are known to kill it.
import type { MobSpawn, Place } from '../../dungeons/places/spawn-file.ts';
import { measureWalked } from './bundle.ts';
import { settleChoices } from './choices.ts';
import type { FloorGrid } from '../floors/floor-grid.ts';
import { findPlace, measureWalks } from '../floors/floor-search.ts';
import { type Layout, createLayout } from './layout.ts';
import { createLegTable } from './legs.ts';
import { type Pack, countMobs, createPacks, measureFight } from '../packs/packs.ts';
import { listPosts } from '../packs/patrol.ts';
import { type RoutePlan, getMob } from '../plan.ts';
import { createSight } from '../packs/sight.ts';
import { createStops } from './stops.ts';
import { planTour } from './tour.ts';
import { type QuestVisit, type Walk, walkTour } from './walk.ts';

/** A mob of a pack, and the place where the group meets it. */
interface RouteMob {
  readonly mobId: number;
  readonly count: number;
  readonly place: Place;
}

/** A pack, and what the route does about it. */
interface RoutePack {
  readonly mobs: readonly RouteMob[];
  readonly bossId: number | null;
  readonly count: number;
  readonly floor: number;
  readonly isScripted: boolean;
  /** Where on the way it is pulled, as an index in `way`, or null for one that is left alone. */
  readonly at: number | null;
  /** Yards on foot from the way, or `Infinity` when no way leads there. */
  readonly distance: number;
}

interface Route {
  readonly grid: FloorGrid;
  /** The floors that the group walks over. */
  readonly way: readonly number[];
  /** A place for each floor of the way, without the corners of the grid. */
  readonly line: readonly Place[];
  readonly walkYards: number;
  readonly packs: readonly RoutePack[];
  readonly quests: readonly QuestVisit[];
  /** The spawns that no way leads to. */
  readonly lost: readonly MobSpawn[];
  readonly skippedIds: readonly number[];
  readonly unreachedIds: readonly number[];
}

/** A pack and its place on the way so far. */
interface PackChoice {
  readonly pack: Pack;
  readonly at: number | null;
  readonly distance: number;
}

/** Yards from the way to a mob that a script brings and that is fought. */
const SCRIPT_YARDS = 25;
/** Yards on foot from the way to a pack that is pulled when groups usually kill it, and to one that always is when it's weak. */
const BESIDE_YARDS = 30;
const CLOSE_YARDS = 20;
/** Yards that aren't walked are unknown from here on. */
const FARTHEST = 400;
/** A height counts this many times when looking for the closest place on the way. */
const HEIGHT_WEIGHT = 3;

const measureGap = (first: Place, second: Place): number => Math.hypot(first.x - second.x, first.y - second.y, (first.z - second.z) * HEIGHT_WEIGHT);

/** Finds the index of the place that is the closest to another one. */
const findClosest = (places: readonly Place[], place: Place): number => {
  let closest = 0;
  let least = Infinity;
  for (const [index, other] of places.entries()) {
    const gap = measureGap(place, other);
    if (gap >= least) continue;
    least = gap;
    closest = index;
  }
  return closest;
};

/** Whether a pack beside the way is pulled: a weak one next to it always, and others while groups are known to kill as many. */
const isTaken = (plan: RoutePlan, { pack, distance }: PackChoice, killed: ReadonlyMap<number, number>): boolean => {
  const isWeak = pack.mobs.every(({ spawn }) => getMob(plan, spawn.mobId).isWeak && !getMob(plan, spawn.mobId).isCalm);
  if (distance <= CLOSE_YARDS && isWeak) return true;
  const usual = pack.mobs.filter(({ spawn, count }) => (killed.get(spawn.mobId) ?? 0) + count <= getMob(plan, spawn.mobId).usualKills + 0.5);
  return countMobs(usual) * 2 >= countMobs(pack.mobs);
};

/** Chooses what is pulled apart from what notices the group: the scripted mobs close to the way, and packs right beside it. */
const choosePacks = (plan: RoutePlan, { grid }: Layout, packs: readonly Pack[], { way, line, pulledAt }: Walk): readonly PackChoice[] => {
  const distances = measureWalks(grid, way, FARTHEST);
  const findPull = (pack: Pack): number => findClosest(line, findPlace(grid, pack.floor));
  const choices = packs.map((pack, index): PackChoice => {
    const distance = distances[pack.floor] ?? Infinity;
    return { pack, distance, at: pulledAt.get(index) ?? (pack.isScripted && distance <= SCRIPT_YARDS ? findPull(pack) : null) };
  });
  const killed = new Map<number, number>();
  const killPack = ({ mobs }: Pack): void => {
    for (const { spawn, count } of mobs) killed.set(spawn.mobId, (killed.get(spawn.mobId) ?? 0) + count);
  };
  for (const { pack, at } of choices) if (at !== null) killPack(pack);
  const taken = new Set<Pack>();
  const beside = choices.filter(({ pack, at, distance }) => at === null && !pack.isScripted && pack.bossId === null && distance <= BESIDE_YARDS);
  for (const choice of beside.toSorted((first, second) => first.distance - second.distance)) {
    if (!isTaken(plan, choice, killed)) continue;
    taken.add(choice.pack);
    killPack(choice.pack);
  }
  return choices.map((choice) => (taken.has(choice.pack) ? { ...choice, at: findPull(choice.pack) } : choice));
};

/** Gives the places of a pack's mobs. A patrol is met where its path comes the closest to the way. */
const meetPack = (layout: Layout, line: readonly Place[], { pack, at, distance }: PackChoice): RoutePack => {
  const { mobs, bossId, floor, isScripted } = pack;
  const leader = mobs[0]?.spawn;
  const here = at === null ? undefined : line[at];
  const posts = leader && here ? listPosts(layout, leader).map((post) => findPlace(layout.grid, post)) : [];
  const post = here && posts[findClosest(posts, here)];
  const move = ({ x, y, z }: Place): Place => (leader && post ? { x: x - leader.x + post.x, y: y - leader.y + post.y, z: z - leader.z + post.z } : { x, y, z });
  return { mobs: mobs.map(({ spawn, count }) => ({ mobId: spawn.mobId, count, place: move(spawn) })), bossId, count: countMobs(mobs), floor, isScripted, at, distance };
};

/** Finds the route through a dungeon from its solid triangles, nine numbers each in world yards. */
const findRoute = (plan: RoutePlan, bossOrder: ReadonlyMap<number, number>, solids: readonly Float32Array[]): Route => {
  const layout = createLayout(plan, solids);
  const packs = createPacks(plan, layout);
  const sight = createSight(plan, layout, packs);
  const fights = packs.map(({ mobs }) => measureFight(plan, mobs));
  const stops = createStops({ plan, layout, packs, bossOrder });
  const floors = [...stops.bosses, ...stops.gates, ...stops.options].flatMap(({ spots }) => spots.map(({ floor }) => floor));
  const table = createLegTable(layout, sight, fights, [...new Set([layout.door, ...floors])]);
  const { tour, skippedIds, unreachedIds } = planTour({ plan, packs, fights, door: layout.door, table }, stops);
  const met = settleChoices(plan, packs, tour);
  const walk = walkTour({ layout, sight, fights: met.map(({ mobs }) => measureFight(plan, mobs)) }, tour);
  const choices = choosePacks(plan, layout, met, walk).filter(({ pack }) => pack.mobs.length > 0);
  return {
    grid: layout.grid,
    way: walk.way,
    line: walk.line,
    walkYards: measureWalked(walk.line).at(-1) ?? 0,
    packs: choices.map((choice) => meetPack(layout, walk.line, choice)),
    quests: walk.quests,
    lost: layout.lost,
    skippedIds,
    unreachedIds,
  };
};

export { findRoute };
export type { Route, RouteMob, RoutePack };
