// The sites of a zone where a gatherer can stop, and the spawn pools that their nodes come from.
import { GATHER_SECONDS } from '../../domain/loop.ts';
import { findRemountSeconds } from '../../domain/combat.ts';
import { sumBy } from '../../domain/statistics.ts';
import type { NodeType, Profession, ZoneNodes } from '../../schema/gathering.ts';
import { GATHERER } from '../paths/mob-cost.ts';
import type { ZonePaths } from '../paths/paths-file.ts';

/** The character that a loop is made for, and how it plays. */
interface LoopSettings {
  readonly profession: Profession;
  readonly skill: number;
  /** Yards a second while riding. */
  readonly speed: number;
  /** The index of the fall setting in the paths file. */
  readonly fall: number;
  /** Layer swaps in an hour. */
  readonly layerSwaps: number;
}

/** What the loops of a zone are found with. */
interface ZoneFacts {
  readonly zone: ZoneNodes;
  readonly types: ReadonlyMap<number, NodeType>;
  readonly paths: ZonePaths;
  /** The lines of the paths, as x and y in turn. */
  readonly lines: readonly (readonly number[])[];
  /** Finds what one unit of an item earns, in copper. */
  readonly findPrice: (itemId: number) => number;
}

/** One kind of node in one spawn pool. */
interface GatherPool {
  readonly nodeId: number;
  /** How many nodes it keeps up. */
  readonly nodesUp: number;
  readonly respawnSeconds: number;
  /** Copper that one node earns. */
  readonly copper: number;
}

/** What can be up at a site from one pool. */
interface SiteNode {
  /** The pool's index. */
  readonly pool: number;
  /** The chance that a node is up while the pool is full. */
  readonly chance: number;
  /** Seconds that a stop for it takes, without the way there. */
  readonly seconds: number;
}

/** A site where the gatherer can stop. */
interface GatherSite {
  /** The site's index in the zone's `sites`. */
  readonly index: number;
  readonly nodes: readonly SiteNode[];
  /** Copper that a visit earns on average while every pool is full. */
  readonly copper: number;
  /** The health of the mobs that are fought there. */
  readonly mobHealth: number;
}

interface GatherSites {
  readonly pools: readonly GatherPool[];
  readonly sites: readonly GatherSite[];
}

const DEFAULT_RESPAWN = 300;

/** Finds what the nodes of a zone earn, and where to stop for them. Nobody stops where the mobs would win. */
const createGatherSites = ({ zone, types, paths: { legs, fights }, findPrice }: ZoneFacts, { profession, skill, speed, fall }: LoopSettings): GatherSites => {
  const pools: (GatherPool & { nodesUp: number })[] = [];
  const poolIndexes = new Map<string, number>();
  const seenCounts = new Map<number, number>();
  const reachable = legs[fall] ?? legs[0];
  /** Finds the pool of the next site of a node. A pool counts all of its sites, also those that no loop can visit. */
  const findPool = (nodeId: number, { yields, gathers, respawnSeconds }: NodeType, order: number): number => {
    const name = `${nodeId}/${zone.pools?.get(nodeId)?.[order] ?? 0}`;
    const index = poolIndexes.get(name) ?? pools.length;
    poolIndexes.set(name, index);
    if (index === pools.length) {
      const copper = sumBy(yields, ({ itemId, units }) => units * (gathers || 1) * findPrice(itemId));
      pools.push({ nodeId, nodesUp: 0, respawnSeconds: respawnSeconds || DEFAULT_RESPAWN, copper });
    }
    return index;
  };
  const sites = zone.sites.flatMap(({ nodeIds }, index) => {
    const { health: mobHealth, isOverwhelming } = fights.get(index) ?? { health: 0, isOverwhelming: false };
    const nodes: SiteNode[] = [];
    for (const nodeId of nodeIds) {
      const order = seenCounts.get(nodeId) ?? 0;
      seenCounts.set(nodeId, order + 1);
      const type = types.get(nodeId);
      if (type?.profession !== profession || type.skill > skill) continue;
      const chance = (zone.shareUp.get(nodeId) ?? 0) / nodeIds.length;
      const poolIndex = findPool(nodeId, type, order);
      const pool = pools[poolIndex];
      if (pool) pool.nodesUp += chance;
      const seconds = findRemountSeconds(speed) + GATHER_SECONDS * (type.gathers || 1) + mobHealth / GATHERER.damagePerSecond;
      if (chance > 0) nodes.push({ pool: poolIndex, chance, seconds });
    }
    if (nodes.length === 0 || isOverwhelming || !reachable?.has(index)) return [];
    return [{ index, nodes, copper: sumBy(nodes, ({ pool, chance }) => chance * (pools[pool]?.copper ?? 0)), mobHealth }];
  });
  return { pools, sites };
};

export { createGatherSites };
export type { GatherPool, GatherSite, LoopSettings, ZoneFacts };
