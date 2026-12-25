// Turns a route into the map that the site shows: `dungeon-maps/<map>.json`.
import { sumBy } from '../../../domain/statistics.ts';
import type { MobCount } from '../../../schema/dungeon.ts';
import type { DungeonMap, DungeonPoint, DungeonSpot, QuestStop } from '../../../schema/dungeon-map.ts';
import type { Place } from '../../dungeons/places/spawn-file.ts';
import { roundTo } from '../../round.ts';
import { measureWalked } from '../route/bundle.ts';
import type { DungeonDescription } from '../description.ts';
import { findFloor, measureWalks } from '../floors/floor-search.ts';
import type { MapCorner } from '../floors/near-floors.ts';
import { type Pull, findPartStarts, groupPulls } from './pulls.ts';
import type { Route, RouteMob, RoutePack } from '../route/route.ts';

/** Where a dungeon's map lies in the world. */
interface MapFrame extends MapCorner {
  /** Its width and height in yards. */
  readonly size: readonly [width: number, height: number];
}

/** A route with its pulls and the parts of its map. */
interface MappedRoute {
  readonly route: Route;
  readonly pulls: readonly Pull[];
  /** Where on the way each part starts, as an index in `way`. */
  readonly partStarts: readonly number[];
  readonly frame: MapFrame;
}

/** The places of the way that the map keeps. */
interface ShortWay {
  /** Their indexes in the route's own way. */
  readonly kept: readonly number[];
  /** Finds the place in the short way for an index of the route's own way. */
  readonly findIndex: (at: number) => number;
}

/** Yards of the map around the way and the packs. */
const MAP_MARGIN = 34;
/** The map keeps one place of this many, and every place where the group stops. */
const KEPT_PLACES = 5;
/** Chests and nodes this many yards from the way or a pull are taken along. */
const LOOT_YARDS = 25;
/** Yards from an object to its floor. */
const OBJECT_REACH = 5;

const createFrame = ({ line, packs }: Route): MapFrame => {
  const places = [...line, ...packs.flatMap(({ mobs }) => mobs.map(({ place }) => place))];
  const findEdge = (measure: (place: Place) => number): number => Math.ceil(places.reduce((most, place) => Math.max(most, measure(place)), -Infinity)) + MAP_MARGIN;
  const [north, west] = [findEdge(({ x }) => x), findEdge(({ y }) => y)];
  return { north, west, size: [findEdge(({ y }) => -y) + west, findEdge(({ x }) => -x) + north] };
};

const mapRoute = (route: Route): MappedRoute => {
  const pulls = groupPulls(route);
  return { route, pulls, partStarts: findPartStarts(route.line, pulls), frame: createFrame(route) };
};

const shortenWay = ({ route: { way, quests }, pulls }: MappedRoute): ShortWay => {
  const stops = new Set([...pulls, ...quests].map(({ at }) => at));
  const kept = [...way.keys()].filter((index) => index % KEPT_PLACES === 0 || index === way.length - 1 || stops.has(index));
  return { kept, findIndex: (at) => kept.findIndex((index) => index >= at) };
};

const toPoint = ({ x, y, z }: Place, { north, west }: MapCorner): DungeonPoint => ({ east: roundTo(west - y, 1), south: roundTo(north - x, 1), height: roundTo(z, 1) });

/** Puts the mobs that can stand at the same place together. */
const createSpots = (packs: readonly RoutePack[], corner: MapCorner): readonly DungeonSpot[] => {
  const spots = new Map<string, DungeonSpot>();
  for (const { mobId, count, place } of packs.flatMap(({ mobs }) => mobs)) {
    const point = toPoint(place, corner);
    const key = `${point.east},${point.south},${point.height}`;
    spots.set(key, { point, mobs: [...(spots.get(key)?.mobs ?? []), { mobId, count }] });
  }
  return [...spots.values()];
};

/** Lists the mobs that are somewhere in the dungeon, but not on the map, with how many of them a run kills. */
const listUnplaced = ({ unplaced, dungeon, shares }: DungeonDescription, { lost, packs }: Route): readonly MobCount[] => {
  const hidden = packs.filter(({ at, isScripted, distance }) => at === null && isScripted && distance === Infinity).flatMap(({ mobs }) => mobs);
  return [...unplaced, ...lost, ...hidden].map(({ mobId, count }) => ({ mobId, count: count * (dungeon.bossIds.includes(mobId) ? 1 : shares.findShare(mobId)) }));
};

const countKills = (mobs: readonly (MobCount | RouteMob)[]): readonly MobCount[] => {
  const kills = new Map<number, number>();
  for (const { mobId, count } of mobs) kills.set(mobId, (kills.get(mobId) ?? 0) + count);
  return [...kills].map(([mobId, count]) => ({ mobId, count: roundTo(count, 2) }));
};

/** Counts how many of each of the dungeon's objects are close to the way or a pull. */
const countObjects = ({ dungeon, objects }: DungeonDescription, { route: { grid, way }, pulls }: MappedRoute): readonly number[] => {
  const distances = measureWalks(grid, [...way, ...pulls.flatMap(({ packs }) => packs.map(({ floor }) => floor))], LOOT_YARDS);
  const isClose = (place: Place): boolean => {
    const floor = findFloor(grid, place, OBJECT_REACH);
    return floor !== null && distances[floor] !== Infinity;
  };
  const close = objects.filter(isClose);
  return dungeon.objects.map(({ objectId }) => roundTo(sumBy(close.filter((object) => object.objectId === objectId), ({ count }) => count), 2));
};

const createQuestStops = ({ questPlaces }: DungeonDescription, { route: { quests }, frame }: MappedRoute, { findIndex }: ShortWay): readonly QuestStop[] =>
  quests.map(({ quest, at, place }) => {
    const { target, quests: names } = questPlaces[quest] ?? { target: '', quests: [] };
    return { at: findIndex(at), point: toPoint(place, frame), target, quests: names };
  });

const createDungeonMap = (description: DungeonDescription, mapped: MappedRoute, mapName: string): DungeonMap => {
  const { route, pulls, partStarts, frame } = mapped;
  const shortWay = shortenWay(mapped);
  const { kept, findIndex } = shortWay;
  const walked = measureWalked(route.line);
  const unplaced = listUnplaced(description, route);
  const killed = pulls.flatMap(({ packs }) => packs.flatMap(({ mobs }) => mobs));
  return {
    size: frame.size,
    way: kept.map((index) => toPoint(route.line[index] ?? { x: 0, y: 0, z: 0 }, frame)),
    walkedYards: kept.map((index) => Math.round(walked[index] ?? 0)),
    pulls: pulls.map(({ at, bossId, packs }) => ({ at: findIndex(at), bossId, spots: createSpots(packs, frame) })),
    quests: createQuestStops(description, mapped, shortWay),
    skipped: route.packs
      .filter(({ at, isScripted }) => at === null && !isScripted)
      .map((pack) => ({ distance: Number.isFinite(pack.distance) ? Math.round(pack.distance) : -1, spots: createSpots([pack], frame) })),
    unplaced: unplaced.map(({ mobId, count }) => ({ mobId, count: roundTo(count, 2) })),
    partStarts: partStarts.length > 1 ? partStarts.map(findIndex) : [],
    run: { mobs: countKills([...killed, ...unplaced]), objectCounts: countObjects(description, mapped), walkYards: Math.round(route.walkYards), map: mapName },
  };
};

export { MAP_MARGIN, createDungeonMap, mapRoute };
export type { MapFrame, MappedRoute };
