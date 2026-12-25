// Walks a tour: the floors and the line of its way, and where on it each pack is fought.
import type { Place } from '../../dungeons/places/spawn-file.ts';
import { bundleLine } from './bundle.ts';
import { findPlace, listNearby, measureWalks } from '../floors/floor-search.ts';
import type { Layout } from './layout.ts';
import { createFightCost } from './legs.ts';
import { type Toll, WALL_YARDS, measureWallYards, smoothLeg, straightenLeg } from '../floors/passage.ts';
import { type Sight, listWatchers } from '../packs/sight.ts';
import { SQUARE } from '../floors/surfaces.ts';
import type { Tour } from './tour.ts';
import { WALK_SPEED, findQuickest, traceWay } from '../floors/travel.ts';

/** A quest's stop on the way. */
interface QuestVisit {
  /** Which of the plan's quest places it is. */
  readonly quest: number;
  /** Where on the way it is, as an index in `way`. */
  readonly at: number;
  readonly place: Place;
}

interface Walk {
  /** The floors that the group walks over. */
  readonly way: readonly number[];
  /** A place for each floor of the way, without the corners of the grid. */
  readonly line: readonly Place[];
  /** Where on the way each pack that is fought is met. */
  readonly pulledAt: ReadonlyMap<number, number>;
  readonly quests: readonly QuestVisit[];
}

/** What a group walks through. */
interface WalkContext {
  readonly layout: Layout;
  readonly sight: Sight;
  /** The seconds of the fight with each pack. */
  readonly fights: readonly number[];
}

/** Yards that the middle of a passage may be from the quickest way through it. */
const ASIDE_YARDS = 16;
/** A yard along a wall counts this many times more. */
const WALL_COST = 4;
/** A yard on ground that the way was on before counts this much less, so that it comes back on the same line. */
const KNOWN_GROUND = -0.55;
/** Yards around the way that count as the same ground. */
const GROUND_YARDS = 1.5;
/** Seconds that waking another pack costs on top of the fight. */
const WAKE_SECONDS = 60;

/** Finds what a leg costs that stays near the quickest one and wakes no other packs. */
const createMiddleCost = ({ layout, sight, fights }: WalkContext, quickest: readonly number[], deadPacks: ReadonlySet<number>): ((from: number, to: number) => number) => {
  const { zones, watchers } = sight;
  const distances = measureWalks(layout.grid, quickest, ASIDE_YARDS);
  const met = new Set(quickest.flatMap((floor) => listWatchers(sight, floor)));
  return (from, to) => {
    let seconds = distances[to] === Infinity ? 1 : 0;
    const [zone, next] = [zones[from] ?? 0, zones[to] ?? 0];
    if (next === 0 || next === zone) return seconds;
    for (const pack of watchers[next] ?? []) {
      if (!deadPacks.has(pack) && !met.has(pack) && !watchers[zone]?.includes(pack)) seconds += WAKE_SECONDS + (fights[pack] ?? 0);
    }
    return seconds;
  };
};

/** Creates the function that lays the leg to a floor: near the quickest one, but down the middle of the passage. */
const createLegLayer = (context: WalkContext, findShare: Toll['findShare']): ((from: number, to: number, deadPacks: ReadonlySet<number>) => readonly number[]) => {
  const { layout, sight, fights } = context;
  return (from, to, deadPacks) => {
    const quickest = traceWay(findQuickest(layout.grid, { from, targets: [to], findExtra: createFightCost(sight, fights, deadPacks) }), from, to);
    const findCost = createMiddleCost(context, quickest, deadPacks);
    const findExtra = (floor: number, next: number): number => findShare(next) * SQUARE * (1 / WALK_SPEED) + findCost(floor, next);
    const middle = traceWay(findQuickest(layout.grid, { from, targets: [to], findExtra }), from, to);
    return straightenLeg(layout.grid, middle, { findShare, findExtra: (floor, next) => findCost(floor, next) * WALK_SPEED });
  };
};

const walkTour = (context: WalkContext, tour: Tour): Walk => {
  const { grid, door } = context.layout;
  const wallYards = measureWallYards(grid);
  const knownGround = new Uint8Array(grid.squares.length);
  const layLeg = createLegLayer(context, (floor) => (knownGround[floor] === 1 ? KNOWN_GROUND : WALL_COST * (1 - (wallYards[floor] ?? 0) / WALL_YARDS) ** 2));
  const way = [door];
  const line = [findPlace(grid, door)];
  const stops = new Set([0]);
  const quests: QuestVisit[] = [];
  const pulledAt = new Map<number, number>();
  const deadPacks = new Set<number>();
  const fightPacks = (packs: readonly number[]): void => {
    for (const pack of packs) {
      deadPacks.add(pack);
      if (!pulledAt.has(pack)) pulledAt.set(pack, way.length - 1);
    }
  };
  fightPacks(listWatchers(context.sight, door));
  for (const { stop, spot } of tour) {
    const leg = layLeg(way.at(-1) ?? door, spot.floor, deadPacks);
    line.push(...smoothLeg(grid, leg, wallYards).slice(1));
    for (const floor of leg.slice(1)) {
      way.push(floor);
      fightPacks(listWatchers(context.sight, floor));
    }
    for (const floor of leg) for (const near of listNearby(grid, floor, GROUND_YARDS)) knownGround[near] = 1;
    if (spot.pack !== null) fightPacks([spot.pack]);
    stops.add(way.length - 1);
    if (stop.quest !== null) quests.push({ quest: stop.quest, at: way.length - 1, place: spot.place });
  }
  return { way, line: bundleLine(grid, way, line, stops), pulledAt, quests };
};

export { walkTour };
export type { QuestVisit, Walk, WalkContext };
