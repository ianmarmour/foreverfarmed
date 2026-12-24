// Every plant and vein of WoW Forever, and where they grow. The places come from QuestieDB. GatherMate2 has them for the new
// zones, where QuestieDB has none yet.
import type { NodeCatalog, NodeType, ZoneNodes } from '../../schema/gathering.ts';
import { roundTo } from '../round.ts';
import type { ClassicWorld } from '../sources/classic.ts';
import type { GatherMateData } from '../sources/gathermate.ts';
import type { QuestieObject } from '../sources/questie.ts';
import type { WowheadRecord } from '../sources/wowhead.ts';
import { findNewNode } from '../new-nodes.ts';
import { type GrowingSites, joinSharedSpots } from './shared-spots.ts';
import { assignPools } from './site-pools.ts';
import { matchKinds, mergeSites, pickSpawns, placeNode, placePins } from './sites.ts';
import { type SpawnPools, createSpawnPools, findShareUp, findTypicalPoolSize, listSharesUp } from './spawn-pools.ts';
import type { ZoneArea } from './zone-maps.ts';

/** What the catalog is worked out from. */
interface CatalogSources {
  readonly types: ReadonlyMap<number, NodeType>;
  readonly areas: ReadonlyMap<number, ZoneArea>;
  readonly world: ClassicWorld;
  readonly objects: ReadonlyMap<number, QuestieObject>;
  readonly gatherMate: readonly GatherMateData[];
  /** The Wowhead page of each object. */
  readonly recorded: ReadonlyMap<number, WowheadRecord>;
}

/** The 1.12 game's pools and how much of each node they keep up in the whole world. */
interface WorldShares {
  readonly spawnPools: SpawnPools;
  readonly poolSize: number;
  readonly shares: ReadonlyMap<number, number>;
}

/** A node on a timer this long, such as Black Lotus, is up in only one place of a zone. */
const LONG_RESPAWN = 3600;
const MAREFOIL = { nodeId: -4402, objectId: 566788 };

/** The zones that QuestieDB knows, with the places of every node. */
const collectQuestieZones = ({ types, areas, world, objects }: CatalogSources, { spawnPools, shares }: WorldShares): ReadonlyMap<number, GrowingSites> => {
  const zones = new Map<number, GrowingSites>();
  for (const nodeId of types.keys()) {
    const spawns = world.objectSpawns.get(nodeId) ?? [];
    for (const [zoneId, found] of placeNode(nodeId, objects.get(nodeId)?.spawns ?? new Map(), areas, spawns)) {
      const area = areas.get(zoneId);
      if (!area) continue;
      const zone = zones.get(zoneId) ?? { sites: [], shareUp: new Map() };
      const share = findShareUp(spawnPools, pickSpawns(area, spawns)) ?? shares.get(nodeId) ?? 1;
      zones.set(zoneId, { sites: mergeSites(area, found, zone.sites), shareUp: new Map([...zone.shareUp, [nodeId, roundTo(share, 3)]]) });
    }
  }
  return zones;
};

/**
 * The node that a name stands for. Several objects can have one name, such as Mountain Silversage and its copies for events,
 * and the one that spawns most is meant.
 */
const createNodeFinder = ({ types, world }: CatalogSources, { profession }: GatherMateData) => {
  const countSpawns = (nodeId: number): number => world.objects.get(nodeId)?.spawnCount ?? 0;
  return (names: readonly string[], kindId: number): number | null => {
    const named = [...types].filter(([nodeId, type]) => nodeId > 0 && type.profession === profession && names.includes(type.name)).map(([nodeId]) => nodeId);
    const [most] = named.toSorted((first, second) => countSpawns(second) - countSpawns(first));
    const added = findNewNode(kindId);
    return most ?? (added?.profession === profession ? added.nodeId : null);
  };
};

/** The zones that only GatherMate2 knows. It has no Marefoil, so those places come from Wowhead's map. */
const collectNewZones = (sources: CatalogSources, { shares }: WorldShares, known: ReadonlyMap<number, unknown>): ReadonlyMap<number, GrowingSites> => {
  const zones = new Map<number, GrowingSites>();
  for (const data of sources.gatherMate) {
    const nodeIds = matchKinds(data, createNodeFinder(sources, data));
    for (const [zoneId, area] of sources.areas) {
      const pins = data.pins.get(area.pictureId);
      if (!pins || known.has(zoneId)) continue;
      const found = placePins(pins, nodeIds);
      const recorded = data.profession === 'herbalism' ? (sources.recorded.get(MAREFOIL.objectId)?.pins.get(area.name) ?? []) : [];
      const extra = found.some(({ nodeId }) => nodeId === MAREFOIL.nodeId) ? [] : recorded.map(({ x, y }) => ({ x, y, nodeId: MAREFOIL.nodeId, height: null }));
      const zone = zones.get(zoneId) ?? { sites: [], shareUp: new Map() };
      const foundIds = [...new Set([...found, ...extra].map(({ nodeId }) => nodeId))];
      const shareUp = new Map([...zone.shareUp, ...foundIds.map((nodeId): [number, number] => [nodeId, roundTo(shares.get(nodeId) ?? 1, 3)])]);
      zones.set(zoneId, { sites: mergeSites(area, [...found, ...extra], zone.sites), shareUp });
    }
  }
  return zones;
};

/** Adds the pools of a zone, and keeps nodes with a long timer to one at a time. */
const finishZone = (area: ZoneArea, { sites, shareUp }: GrowingSites, { types, world }: CatalogSources, { spawnPools, poolSize }: WorldShares): ZoneNodes => {
  const nodes = [...shareUp].map(([nodeId, share]) => {
    const own = sites.filter(({ nodeIds }) => nodeIds.includes(nodeId));
    const isRare = (types.get(nodeId)?.respawnSeconds ?? 0) >= LONG_RESPAWN;
    return {
      nodeId,
      share: isRare && own.length > 0 ? roundTo(Math.min(share, 1 / own.length), 3) : share,
      pools: isRare ? null : assignPools(area, own, pickSpawns(area, world.objectSpawns.get(nodeId) ?? []), spawnPools, poolSize),
    };
  });
  const pools = nodes.flatMap(({ nodeId, pools: ofSites }): (readonly [number, readonly number[]])[] => (ofSites ? [[nodeId, ofSites]] : []));
  return {
    mapId: area.mapId,
    box: area.box,
    sites,
    shareUp: new Map(nodes.map(({ nodeId, share }) => [nodeId, share])),
    pools: pools.length > 0 ? new Map(pools) : null,
  };
};

const createNodeCatalog = (sources: CatalogSources): NodeCatalog => {
  const { areas, types, world } = sources;
  const spawnPools = createSpawnPools(world);
  const shares = { spawnPools, poolSize: findTypicalPoolSize(spawnPools, world), shares: listSharesUp(spawnPools, types, world) };
  const questieZones = collectQuestieZones(sources, shares);
  const newZones = collectNewZones(sources, shares, questieZones);
  const zones = [...questieZones, ...newZones].flatMap(([zoneId, zone]): (readonly [number, ZoneNodes])[] => {
    const area = areas.get(zoneId);
    if (!area || zone.sites.length === 0) return [];
    return [[zoneId, finishZone(area, newZones.has(zoneId) ? joinSharedSpots(area, zone, types) : zone, sources, shares)]];
  });
  return { types, zones: new Map(zones) };
};

export { createNodeCatalog };
export type { CatalogSources };
