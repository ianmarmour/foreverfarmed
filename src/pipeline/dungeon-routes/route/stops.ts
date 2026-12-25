// Everything that a route may visit: bosses, what has to die before a boss can be fought, and quests.
import type { Place } from '../../dungeons/places/spawn-file.ts';
import { countTo } from '../../requests/batch.ts';
import { findFloor } from '../floors/floor-search.ts';
import type { Layout } from './layout.ts';
import { type Pack, findPacks } from '../packs/packs.ts';
import { type RoutePlan, getMob, isBoss } from '../plan.ts';

/** A place where a stop can be. */
interface Spot {
  readonly floor: number;
  /** The pack that is fought there, or null. */
  readonly pack: number | null;
  readonly place: Place;
}

interface Stop {
  /** The boss that is met here, or null. */
  readonly bossId: number | null;
  /** Which of the plan's quest places this is, or null. */
  readonly quest: number | null;
  /** Which of the plan's gates this belongs to, or null. */
  readonly gate: number | null;
  /** The boss that comes after this one's gate, or null. */
  readonly gatedBossId: number | null;
  /** Its place in the game's own order, or null when that isn't known. */
  readonly order: number | null;
  /** The group goes to one of these. */
  readonly spots: readonly Spot[];
}

/** The stops that a run makes, and the ones that it makes when they are close. */
interface Stops {
  readonly bosses: readonly Stop[];
  readonly gates: readonly Stop[];
  readonly options: readonly Stop[];
}

/** What the stops are made from. */
interface StopContext {
  readonly plan: RoutePlan;
  readonly layout: Layout;
  readonly packs: readonly Pack[];
  /** The place of each boss in the game's own order. */
  readonly bossOrder: ReadonlyMap<number, number>;
}

/** Yards from a quest's place to its floor. */
const QUEST_REACH = 5;

const listBossSpots = ({ layout, packs }: StopContext, bossId: number): readonly Spot[] => {
  const floors = new Map([...layout.spawns, ...layout.scripted].map(({ spawn, floor }) => [spawn, floor]));
  return packs.flatMap(({ mobs }, pack) => {
    const spawn = mobs.find((mob) => mob.spawn.mobId === bossId)?.spawn;
    const floor = spawn && floors.get(spawn);
    return spawn && floor !== undefined ? [{ floor, pack, place: spawn }] : [];
  });
};

/** Lists the stops that open the ways to the bosses. */
const createGateStops = ({ plan, layout, packs }: StopContext, bosses: readonly Stop[]): readonly Stop[] => {
  const packOf = findPacks(packs);
  const floors = new Map(layout.spawns.map(({ spawn, floor }) => [spawn, floor]));
  return plan.gates.flatMap(({ bossId, needed, spawns }, gate) => {
    if (!bosses.some((stop) => stop.bossId === bossId)) return [];
    const spots = new Map<number, Spot>();
    for (const spawn of spawns) {
      const [pack, floor] = [packOf.get(spawn), floors.get(spawn)];
      if (pack !== undefined && floor !== undefined) spots.set(pack, { floor, pack, place: spawn });
    }
    const createStop = (choices: readonly Spot[]): Stop => ({ bossId: null, quest: null, gate, gatedBossId: bossId, order: null, spots: choices });
    const all = [...spots.values()];
    return needed !== null && needed < all.length ? countTo(needed).map(() => createStop(all)) : all.map((spot) => createStop([spot]));
  });
};

const createQuestStops = ({ plan, layout: { grid, reachable } }: StopContext): readonly Stop[] =>
  plan.questPlaces.map((places, quest) => ({
    bossId: null,
    quest,
    gate: null,
    gatedBossId: null,
    order: null,
    spots: places.flatMap((place) => {
      const floor = findFloor(grid, place, QUEST_REACH, reachable);
      return floor === null ? [] : [{ floor, pack: null, place }];
    }),
  }));

const createStops = (context: StopContext): Stops => {
  const { plan, packs, bossOrder } = context;
  const bossIds = [...new Set(packs.flatMap(({ mobs }) => mobs.map(({ spawn }) => spawn.mobId)))].filter((mobId) => isBoss(plan, mobId));
  const isGoal = (bossId: number): boolean => getMob(plan, bossId).role === 'goal';
  const neededIds = new Set(bossIds.filter(isGoal).flatMap((bossId) => [bossId, getMob(plan, bossId).afterId]));
  const createBossStop = (bossId: number): Stop => ({
    bossId,
    quest: null,
    gate: null,
    gatedBossId: null,
    order: isGoal(bossId) ? (bossOrder.get(bossId) ?? null) : null,
    spots: listBossSpots(context, bossId),
  });
  const bosses = bossIds.filter((bossId) => neededIds.has(bossId)).map(createBossStop);
  const optionalBosses = bossIds.filter((bossId) => getMob(plan, bossId).role === 'option' && !neededIds.has(bossId)).map(createBossStop);
  const options = [...optionalBosses, ...createQuestStops(context)].filter(({ spots }) => spots.length > 0);
  return { bosses, gates: createGateStops(context, bosses), options };
};

export { createStops };
export type { Spot, Stop, StopContext, Stops };
