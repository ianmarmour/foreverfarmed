// Which packs notice a group that comes by.
import { listNearby, listVisible } from '../floors/floor-search.ts';
import type { Layout } from '../route/layout.ts';
import { type Pack, findPacks } from './packs.ts';
import { listPosts } from './patrol.ts';
import { type RoutePlan, getMob } from '../plan.ts';

/** The packs that notice someone on each floor. */
interface Sight {
  /** For each floor, its place in `watchers`. */
  readonly zones: Int32Array;
  /** The packs that notice someone in each zone. Nothing notices anyone in the first zone. */
  readonly watchers: readonly (readonly number[])[];
}

/** Yards from which a mob notices someone of its own level, and one yard more or less for each level between them. */
const NOTICE_YARDS = 18;
const LEAST_NOTICE = 5;
const MOST_NOTICE = 25;
/** Five players keep this many yards around a line, and a mob that sees any one of them comes. */
const PARTY_YARDS = 4;
/** Someone who is this close is noticed around a corner too, in yards. */
const HEARING_YARDS = 8;
const MOST_WANDERING = 5;

/** Lists the packs that notice someone on a floor. */
const listWatchers = ({ zones, watchers }: Sight, floor: number): readonly number[] => watchers[zones[floor] ?? 0] ?? [];

/** Lists the floors where each pack notices someone. */
const watchFloors = (plan: RoutePlan, layout: Layout, packs: readonly Pack[]): ReadonlyMap<number, ReadonlySet<number>> => {
  const packOf = findPacks(packs);
  const watched = new Map<number, Set<number>>();
  const views = new Map<string, readonly number[]>();
  const listView = (post: number, yards: number): readonly number[] => {
    const key = `${post},${yards}`;
    const view = views.get(key) ?? [...listVisible(layout.grid, post, yards), ...listNearby(layout.grid, post, HEARING_YARDS)];
    views.set(key, view);
    return view;
  };
  for (const { spawn, floor } of layout.spawns) {
    const { level, isCalm } = getMob(plan, spawn.mobId);
    const pack = packOf.get(spawn);
    if (isCalm || pack === undefined) continue;
    const wandering = typeof spawn.roams === 'number' ? Math.min(MOST_WANDERING, spawn.roams) / 2 : 0;
    const yards = Math.max(LEAST_NOTICE, Math.min(MOST_NOTICE, NOTICE_YARDS + level - plan.level)) + PARTY_YARDS + wandering;
    const floors = watched.get(pack) ?? new Set();
    watched.set(pack, floors);
    for (const post of [floor, ...listPosts(layout, spawn)]) for (const seen of listView(post, yards)) floors.add(seen);
  }
  return watched;
};

/** Finds out where each pack notices the group. */
const createSight = (plan: RoutePlan, layout: Layout, packs: readonly Pack[]): Sight => {
  const packsByFloor = new Map<number, number[]>();
  for (const [pack, floors] of watchFloors(plan, layout, packs)) {
    for (const floor of floors) {
      const known = packsByFloor.get(floor);
      if (known) known.push(pack);
      else packsByFloor.set(floor, [pack]);
    }
  }
  const zones = new Int32Array(layout.grid.squares.length);
  const watchers: (readonly number[])[] = [[]];
  const known = new Map<string, number>();
  for (const [floor, list] of packsByFloor) {
    const key = list.join();
    const zone = known.get(key) ?? watchers.length;
    if (zone === watchers.length) watchers.push(list);
    known.set(key, zone);
    zones[floor] = zone;
  }
  return { zones, watchers };
};

export { createSight, listWatchers };
export type { Sight };
