// A dungeon's route in the words and amounts that its map and its list show.
import { type DungeonContext, type DungeonFarm, type KillShare, WALK_SPEED, calculateKill } from '../../../domain/dungeon.ts';
import { sumBy } from '../../../domain/statistics.ts';
import type { DungeonMap, DungeonPoint, DungeonPull, DungeonSpot } from '../../../schema/dungeon-map.ts';
import type { MobCount } from '../../../schema/dungeon.ts';

/** A mob on the map. */
interface RouteDot {
  readonly point: DungeonPoint;
  readonly isBoss: boolean;
  /** Everyone who can stand there. */
  readonly name: string;
}

/** Mobs that are fought together. */
interface RoutePull extends KillShare {
  /** Where on the way it is, as an index in `way`. */
  readonly at: number;
  readonly bossName: string | null;
  readonly dots: readonly RouteDot[];
  /** Who is there besides the boss, such as `3 Ghoul, 2 Skeleton or Zombie`. */
  readonly text: string;
  /** The quests that end at its boss, or an empty text. */
  readonly quests: string;
}

/** A quest close to the way. */
interface RouteStop {
  readonly at: number;
  readonly point: DungeonPoint;
  readonly name: string;
  readonly quests: string;
}

/** A pack that the run leaves standing. */
interface SkippedDots {
  readonly dots: readonly RouteDot[];
  readonly text: string;
}

/** A run through a dungeon. */
interface Route {
  /** Whether everything dies, so that the map shows every mob and no way. */
  readonly isFullClear: boolean;
  /** The map's width and height in yards. */
  readonly size: readonly [number, number];
  readonly way: readonly DungeonPoint[];
  /** Seconds walked at each point of `way`. */
  readonly walkSeconds: readonly number[];
  /** How many times longer groups take than the parts of the run alone. */
  readonly pace: number;
  /** Where on the way each part of the map starts. */
  readonly partStarts: readonly number[];
  readonly pulls: readonly RoutePull[];
  readonly stops: readonly RouteStop[];
  readonly skipped: readonly SkippedDots[];
  /** Whether the run also kills mobs whose place nobody knows. */
  readonly hasUnplacedMobs: boolean;
}

/** What the words on a route come from. */
interface RouteWords {
  /** The name of a mob, or an empty text when nobody knows it. */
  readonly findName: (mobId: number) => string;
  readonly bossIds: ReadonlySet<number>;
}

/** More names than this are cut short. */
const MOST_NAMES = 2;
/** A boss that is there less often than this isn't drawn as one. */
const USUAL = 0.5;
/** Yards from a boss within which a quest is part of its pull. */
const AT_BOSS = 2;

/** The names of the mobs that take turns at a spot, such as `Ghoul or Skeleton`. */
const joinNames = (mobIds: readonly number[], { findName }: RouteWords): string => {
  const names = [...new Set(mobIds.map(findName).filter(Boolean))];
  return names.length > MOST_NAMES ? `${names.slice(0, MOST_NAMES).join(', ')} or other` : names.join(' or ');
};

/** Counts who stands at some spots, the most common first. */
const describeSpots = (spots: readonly DungeonSpot[], words: RouteWords, bossId: number | null = null): string => {
  const counts = new Map<string, number>();
  for (const { mobs } of spots) {
    const names = joinNames(mobs.map(({ mobId }) => mobId).filter((mobId) => mobId !== bossId), words);
    if (names) counts.set(names, (counts.get(names) ?? 0) + 1);
  }
  return [...counts]
    .toSorted((first, second) => second[1] - first[1])
    .map(([names, count]) => (count > 1 ? `${count} ${names}` : names))
    .join(', ');
};

const createDots = (spots: readonly DungeonSpot[], words: RouteWords): RouteDot[] =>
  spots.map(({ point, mobs }) => ({
    point,
    isBoss: mobs.some(({ mobId, count }) => words.bossIds.has(mobId) && count >= USUAL),
    name: joinNames(mobs.map(({ mobId }) => mobId), words),
  }));

/** Works out what one kill of each mob takes and earns, once for each. */
const createKillFinder = (farm: DungeonFarm, context: DungeonContext): ((mobId: number) => KillShare) => {
  const known = new Map<number, KillShare>();
  return (mobId) => {
    const share = known.get(mobId) ?? calculateKill(farm, mobId, context);
    known.set(mobId, share);
    return share;
  };
};

const sumKills = (mobs: readonly MobCount[], findKill: (mobId: number) => KillShare): KillShare => ({
  seconds: sumBy(mobs, ({ mobId, count }) => count * findKill(mobId).seconds),
  copper: sumBy(mobs, ({ mobId, count }) => count * findKill(mobId).copper),
});

const isAtBoss = ({ bossId, spots }: DungeonPull, { east, south }: DungeonPoint): boolean =>
  bossId !== null && spots.some(({ point }) => Math.hypot(point.east - east, point.south - south) < AT_BOSS);

/** Puts a dungeon's map, the names of its mobs, and what they earn together. */
const createRoute = (map: DungeonMap, farm: DungeonFarm, context: DungeonContext, findName: (mobId: number) => string): Route => {
  const words = { findName, bossIds: new Set(farm.dungeon.bossIds) };
  const findKill = createKillFinder(farm, context);
  // A quest that ends at a boss belongs to its pull. The others are stops of their own.
  const quests = map.quests.map((quest) => ({ ...quest, pull: map.pulls.findIndex((pull) => isAtBoss(pull, quest.point)) }));
  return {
    isFullClear: !context.settings.isBossRun,
    size: map.size,
    way: map.way,
    walkSeconds: map.walkedYards.map((yards) => (yards / WALK_SPEED) * farm.pace.factor),
    pace: farm.pace.factor,
    partStarts: map.partStarts.length > 0 ? map.partStarts : [0],
    pulls: map.pulls.map(({ at, bossId, spots }, index) => ({
      at,
      bossName: bossId === null ? null : findName(bossId) || null,
      dots: createDots(spots, words),
      text: describeSpots(spots, words, bossId),
      quests: quests.filter(({ pull }) => pull === index).flatMap((quest) => quest.quests).join(', '),
      ...sumKills(spots.flatMap(({ mobs }) => mobs), findKill),
    })),
    stops: quests.filter(({ pull }) => pull === -1).map(({ at, point, target, quests: names }) => ({ at, point, name: target, quests: names.join(', ') })),
    skipped: map.skipped.map(({ spots }) => ({ dots: createDots(spots, words), text: describeSpots(spots, words) })),
    hasUnplacedMobs: map.unplaced.length > 0,
  };
};

export { createKillFinder, createRoute };
export type { Route, RouteDot, RoutePull, RouteStop, SkippedDots };
