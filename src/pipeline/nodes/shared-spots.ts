// Finds nodes that grow in each other's places. GatherMate2 lists a place once for each node that players found there, and
// where the player stood. Two nodes that don't share their spawns are within 10 yards of each other about 1% of the time (311
// pairs in the zones of the 1.12 game). In Mount Hyjal, Demonsage is in the places of Mountain Silversage 35% of the time, and
// Heavy Thorium Vein in those of Rich Thorium Vein 98% of the time. Those are one set of places that grow either.
import { type MapPlace, measureDistance } from '../../domain/zone.ts';
import type { NodeSite, NodeType } from '../../schema/gathering.ts';
import { roundTo } from '../round.ts';
import type { ZoneArea } from './zone-maps.ts';

/** Two nodes that grow in the same places. */
interface SharedPair {
  readonly rareId: number;
  readonly commonId: number;
  /** How often a place grows the rarer one, from 0 to 1. */
  readonly rareShare: number;
}

/** The sites of a zone and the share of each node's sites that are up. */
interface GrowingSites {
  readonly sites: readonly NodeSite[];
  readonly shareUp: ReadonlyMap<number, number>;
}

/** Yards between two places that may be the same. */
const REACH = 10;
/** The least share of a node's places that another has to be in. */
const LEAST_SHARED = 0.2;
/** Fewer sites than this are too few to tell. */
const LEAST_SITES = 25;

const isClose = ({ scale }: ZoneArea, first: MapPlace, second: MapPlace): boolean => measureDistance(scale, first, second) <= REACH;

/**
 * How often a node was found in a place, when players found it in `found` of `total` places. A place where nobody found it
 * can still grow it, so the number of finds follows from the share of places without one (a Poisson distribution).
 */
const estimateFinds = (found: number, total: number): number => -Math.log(1 - Math.min(found / total, 1 - 0.5 / total));

const comparePair = (area: ZoneArea, sites: readonly NodeSite[], rareId: number, commonId: number): SharedPair | null => {
  const rareSites = sites.filter(({ nodeIds }) => nodeIds.includes(rareId));
  const commonSites = sites.filter(({ nodeIds }) => nodeIds.includes(commonId));
  if (rareSites.length > commonSites.length || rareSites.length < LEAST_SITES) return null;
  const shared = rareSites.filter((site) => commonSites.some((other) => isClose(area, site, other))).length;
  if (shared / rareSites.length < LEAST_SHARED) return null;
  const rareFinds = estimateFinds(shared, commonSites.length);
  return { rareId, commonId, rareShare: rareFinds / (rareFinds + estimateFinds(shared, rareSites.length)) };
};

const findSharedPairs = (area: ZoneArea, sites: readonly NodeSite[], types: ReadonlyMap<number, NodeType>, nodeIds: readonly number[]): readonly SharedPair[] => {
  const pairs: SharedPair[] = [];
  const isPaired = (nodeId: number): boolean => pairs.some(({ rareId, commonId }) => rareId === nodeId || commonId === nodeId);
  for (const first of nodeIds) {
    for (const second of nodeIds) {
      if (first === second || isPaired(first) || isPaired(second) || types.get(first)?.profession !== types.get(second)?.profession) continue;
      const pair = comparePair(area, sites, first, second);
      if (pair) pairs.push(pair);
    }
  }
  return pairs;
};

const addIds = (site: NodeSite, nodeIds: readonly number[]): NodeSite => ({ ...site, nodeIds: [...new Set([...site.nodeIds, ...nodeIds])] });

/** Puts the places of both nodes together into sites that grow either. The first place gives a site its position. */
const joinSites = (area: ZoneArea, sites: readonly NodeSite[], { rareId, commonId }: SharedPair): readonly NodeSite[] => {
  const joined: NodeSite[] = [];
  for (const site of sites) {
    if (!site.nodeIds.includes(rareId) && !site.nodeIds.includes(commonId)) {
      joined.push(site);
      continue;
    }
    const index = joined.findIndex((other) => other.nodeIds.includes(rareId) && isClose(area, site, other));
    const other = joined[index];
    if (other) joined[index] = addIds(other, site.nodeIds);
    else joined.push(addIds(site, [rareId, commonId]));
  }
  return joined;
};

/**
 * Joins the places of nodes that share them. The chance of a node in a place is its share up divided by the number of nodes
 * that the place can grow, so the shares of a pair are set for its mix in place of half and half.
 */
const joinSharedSpots = (area: ZoneArea, { sites, shareUp }: GrowingSites, types: ReadonlyMap<number, NodeType>): GrowingSites => {
  let joined = sites;
  const shares = new Map(shareUp);
  for (const pair of findSharedPairs(area, sites, types, [...shareUp.keys()])) {
    const both = 2 * (shareUp.get(pair.commonId) ?? 0);
    joined = joinSites(area, joined, pair);
    shares.set(pair.rareId, roundTo(both * pair.rareShare, 3)).set(pair.commonId, roundTo(both * (1 - pair.rareShare), 3));
  }
  return { sites: joined, shareUp: shares };
};

export { joinSharedSpots };
export type { GrowingSites };
