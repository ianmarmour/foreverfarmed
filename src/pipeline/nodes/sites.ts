// The places where nodes grow. One place can grow several kinds: a vein that is gold one time can be mithril the next.
import { findWorldPlace, isInside, measureDistance } from '../../domain/zone.ts';
import type { NodeSite } from '../../schema/gathering.ts';
import { roundTo } from '../round.ts';
import type { ClassicSpawn } from '../sources/classic.ts';
import type { GatherMateData, GatherMatePin } from '../sources/gathermate.ts';
import type { MapPoint, Spawns } from '../sources/npc.ts';
import type { ZoneArea } from './zone-maps.ts';

/** Every site of a zone, while they are being collected. */
interface ZoneSites {
  readonly area: ZoneArea;
  readonly sites: readonly NodeSite[];
}

/** A place where players found one kind of node. */
interface FoundNode extends MapPoint {
  readonly nodeId: number;
  readonly height: number | null;
}

/** Yards between places that are the same site. */
const SITE_SIZE = 3;
/** Yards of height between two sites on top of each other, such as a vein on a hill and one in the cave under it. */
const FLOOR_HEIGHT = 6;
/** Yards between a place in WoW Forever and the 1.12 spawn that it is. */
const SPAWN_DISTANCE = 10;

const isSameSite = ({ scale }: ZoneArea, site: NodeSite, found: FoundNode): boolean => {
  if (measureDistance(scale, site, found) > SITE_SIZE) return false;
  return site.height === null || found.height === null || Math.abs(site.height - found.height) < FLOOR_HEIGHT;
};

/** Puts places together into sites. The first place gives a site its position. */
const mergeSites = (area: ZoneArea, places: readonly FoundNode[], known: readonly NodeSite[] = []): readonly NodeSite[] => {
  const sites = [...known];
  for (const found of places) {
    const index = sites.findIndex((site) => isSameSite(area, site, found));
    const site = sites[index];
    if (site) {
      const nodeIds = site.nodeIds.includes(found.nodeId) ? site.nodeIds : [...site.nodeIds, found.nodeId];
      sites[index] = { ...site, nodeIds, height: site.height ?? found.height };
    } else {
      sites.push({ x: roundTo(found.x, 2), y: roundTo(found.y, 2), nodeIds: [found.nodeId], height: found.height });
    }
  }
  return sites;
};

/** The spawn that is closest to a place, up to some yards away. The last one counts when several are as close. */
const findClosestSpawn = ({ box }: ZoneArea, place: MapPoint, spawns: readonly ClassicSpawn[], reach: number): ClassicSpawn | null => {
  const { north, west } = findWorldPlace(box, place);
  let [closest, closestDistance]: [ClassicSpawn | null, number] = [null, reach];
  for (const spawn of spawns) {
    const distance = Math.hypot(spawn.x - north, spawn.y - west);
    if (distance > closestDistance) continue;
    [closest, closestDistance] = [spawn, distance];
  }
  return closest;
};

/** The 1.12 spawns inside a zone's map. */
const pickSpawns = ({ mapId, box }: ZoneArea, spawns: readonly ClassicSpawn[]): readonly ClassicSpawn[] =>
  spawns.filter((spawn) => spawn.mapId === mapId && isInside(box, { north: spawn.x, west: spawn.y }));

/**
 * The places of one kind of node in each zone. The height comes from the 1.12 spawn at the same place, since a vein in a cave
 * is far under the ground that a map shows.
 */
const placeNode = (nodeId: number, places: Spawns, areas: ReadonlyMap<number, ZoneArea>, spawns: readonly ClassicSpawn[]): readonly (readonly [zoneId: number, found: readonly FoundNode[]])[] =>
  [...places].flatMap(([zoneId, points]): (readonly [number, readonly FoundNode[]])[] => {
    const area = areas.get(zoneId);
    if (!area) return [];
    const onMap = spawns.filter(({ mapId }) => mapId === area.mapId);
    const findHeight = (point: MapPoint): number | null => {
      const spawn = findClosestSpawn(area, point, onMap, SPAWN_DISTANCE);
      return spawn ? roundTo(spawn.z, 1) : null;
    };
    return [[zoneId, points.map(({ x, y }) => ({ x, y, nodeId, height: findHeight({ x, y }) }))]];
  });

/** The pins of GatherMate2 on one zone map, for the kinds of node that `nodeIds` knows. */
const placePins = (pins: readonly GatherMatePin[], nodeIds: ReadonlyMap<number, number>): readonly FoundNode[] =>
  pins.flatMap(({ x, y, kindId }) => {
    const nodeId = nodeIds.get(kindId);
    return nodeId === undefined ? [] : [{ x, y, nodeId, height: null }];
  });

/** The node that each of GatherMate2's kinds is, by its names. `findNode` picks one when several nodes have the same name. */
const matchKinds = ({ names }: GatherMateData, findNode: (names: readonly string[], kindId: number) => number | null): ReadonlyMap<number, number> =>
  new Map(
    [...names].flatMap(([kindId, ofKind]): (readonly [number, number])[] => {
      const nodeId = findNode(ofKind, kindId);
      return nodeId === null ? [] : [[kindId, nodeId]];
    }),
  );

export { findClosestSpawn, matchKinds, mergeSites, pickSpawns, placeNode, placePins };
export type { FoundNode, ZoneSites };
