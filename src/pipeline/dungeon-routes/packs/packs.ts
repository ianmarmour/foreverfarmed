// The packs of a dungeon: mobs that stand close to each other and are pulled together.
import { sumBy } from '../../../domain/statistics.ts';
import type { MobSpawn } from '../../dungeons/places/spawn-file.ts';
import { listNearby } from '../floors/floor-search.ts';
import type { Layout, StandingSpawn } from '../route/layout.ts';
import { type RoutePlan, getMob, isBoss } from '../plan.ts';

/** A mob of a pack. */
interface PackMob {
  readonly spawn: MobSpawn;
  /** How many of it are there on average. */
  readonly count: number;
}

interface Pack {
  readonly mobs: readonly PackMob[];
  /** Its boss, or null. */
  readonly bossId: number | null;
  /** The floor of its boss, or of its first mob. */
  readonly floor: number;
  /** Whether a script brings it. */
  readonly isScripted: boolean;
}

/** Yards on foot between the mobs of a pack. */
const PACK_YARDS = 9;
/** The damage of a group a second. */
const GROUP_DAMAGE = 1200;
/** Fights take this many times as long with the drinking after them. */
const DRINKING = 1.25;
/** Seconds to loot a corpse, and seconds to get to a fight. */
const CORPSE_SECONDS = 1.5;
const START_SECONDS = 3;

const countMobs = (mobs: readonly PackMob[]): number => sumBy(mobs, ({ count }) => count);

/** Estimates the seconds that a group needs for a pack. */
const measureFight = (plan: RoutePlan, mobs: readonly PackMob[]): number => {
  if (mobs.length === 0) return 0;
  const health = sumBy(mobs, ({ spawn, count }) => count * getMob(plan, spawn.mobId).health);
  return (health / GROUP_DAMAGE) * DRINKING + CORPSE_SECONDS * countMobs(mobs) + START_SECONDS;
};

/** Finds the boss among some mobs. One that the group goes for comes first. */
const findBoss = (plan: RoutePlan, mobs: readonly PackMob[]): number | null => {
  const goal = mobs.find(({ spawn }) => getMob(plan, spawn.mobId).role === 'goal') ?? mobs.find(({ spawn }) => isBoss(plan, spawn.mobId));
  return goal?.spawn.mobId ?? null;
};

/** Finds the first spawn of a group that a spawn has joined. */
const findRoot = (parents: readonly number[], spawn: number): number => {
  let root = spawn;
  while ((parents[root] ?? root) !== root) root = parents[root] ?? root;
  return root;
};

/** Groups the spawns that are close to each other. A patrol goes only with those on the same path. */
const groupSpawns = ({ grid, spawns }: Layout): readonly (readonly StandingSpawn[])[] => {
  const byFloor = Map.groupBy(spawns.keys(), (index) => spawns[index]?.floor ?? -1);
  const paths = spawns.map(({ spawn: { roams } }) => (roams === null || typeof roams === 'number' ? '' : roams.join()));
  const parents = [...spawns.keys()];
  for (const [index, { floor }] of spawns.entries()) {
    for (const other of listNearby(grid, floor, PACK_YARDS).flatMap((near) => byFloor.get(near) ?? [])) {
      if (paths[other] === paths[index]) parents[findRoot(parents, index)] = findRoot(parents, other);
    }
  }
  return [...Map.groupBy(spawns.keys(), (index) => findRoot(parents, index)).values()].map((group) => group.flatMap((index) => spawns[index] ?? []));
};

const createPack = (plan: RoutePlan, group: readonly StandingSpawn[], isScripted: boolean): Pack => {
  const mobs = group.map(({ spawn }) => ({ spawn, count: spawn.count }));
  const bossId = findBoss(plan, mobs);
  const leader = group.find(({ spawn }) => spawn.mobId === bossId) ?? group[0];
  return { mobs, bossId, floor: leader?.floor ?? -1, isScripted };
};

const createPacks = (plan: RoutePlan, layout: Layout): readonly Pack[] => [
  ...groupSpawns(layout).map((group) => createPack(plan, group, false)),
  ...layout.scripted.map((spawn) => createPack(plan, [spawn], true)),
];

/** Finds the pack of each spawn, by its index. */
const findPacks = (packs: readonly Pack[]): ReadonlyMap<MobSpawn, number> => new Map(packs.flatMap(({ mobs }, pack) => mobs.map(({ spawn }) => [spawn, pack] as const)));

export { countMobs, createPacks, findBoss, findPacks, measureFight };
export type { Pack, PackMob };
