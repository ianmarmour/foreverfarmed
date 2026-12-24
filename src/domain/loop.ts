// What an hour of riding a gathering loop over and over earns, alone in the zone.
//
// A zone's nodes belong to pools. A pool keeps a few nodes up over many sites, and a picked one comes back after its
// respawn at any of the pool's sites. A loop finds it again only as often as the pool's sites are in sight of the loop,
// and what comes back elsewhere stays there. A layer swap starts over with every node up.
import type { Profession } from '../schema/gathering.ts';
import type { LoopIndex, LoopNode, LoopPool, LoopSummary, ZoneLoops } from '../schema/loop.ts';
import { findRemountSeconds } from './combat.ts';
import { HOUR, LAYER_SWAP_CHOICES } from './farm.ts';
import { type PriceBook, findUnitPrice } from './price.ts';
import { addTo, sumBy } from './statistics.ts';

/** The nodes of one pool, as a gatherer on a loop meets them. */
interface Patch {
  /** How many nodes the pool keeps up. */
  readonly nodesUp: number;
  /** The share of its sites that are in sight of the loop. */
  readonly shareInSight: number;
  readonly respawnSeconds: number;
  /** Seconds that one node takes: the detour, the fight, gathering, and remounting. */
  readonly secondsPerNode: number;
}

/** Laps of a loop with stops at what is found on the way. */
interface LapPace {
  readonly lapSeconds: number;
  /** Nodes found an hour, for each patch. */
  readonly nodesPerHour: readonly number[];
}

/** Which gloves a gatherer wears. Lotus Claw finds extra lotus, and the others add skill. */
type GatheringGloves = 'none' | 'skill2' | 'skill5' | 'lotus';

/** The character that gathers, and how it plays. */
interface GatherSettings {
  readonly profession: Profession;
  readonly skill: number;
  /** Yards a second while riding, one of the loop index's speeds. */
  readonly speed: number;
  /** The index of the fall setting in the loop index's `falls`. */
  readonly fall: number;
  readonly gloves: GatheringGloves;
  /** The rank of Bountiful Harvest, from 0. */
  readonly bountifulHarvest: number;
  readonly damagePerSecond: number;
  /** The most layer swaps in an hour. */
  readonly layerSwaps: number;
}

/** What an hour on a loop gives. */
interface LoopHour {
  readonly loop: LoopSummary;
  readonly layerSwaps: number;
  readonly lapSeconds: number;
  /** The part of a lap spent riding. */
  readonly rideSeconds: number;
  readonly nodesPerLap: number;
  /** The health of the mobs fought in a lap. */
  readonly mobHealthPerLap: number;
  /** Units found an hour, by item ID. */
  readonly unitsPerHour: ReadonlyMap<number, number>;
  /** Nodes found an hour that are picked for an item, by item ID. */
  readonly nodesPerHour: ReadonlyMap<number, number>;
}

/** An item that a loop gives, and what an hour of it is worth. */
interface LoopItem {
  readonly itemId: number;
  readonly unitsPerHour: number;
  readonly copperPerHour: number;
}

/** The best loop of a zone on one auction house. */
interface GatherLoop {
  readonly zoneId: number;
  readonly name: string;
  /** The loop's index in the zone's `loops`. */
  readonly loopIndex: number;
  readonly hour: LoopHour;
  readonly copperPerHour: number;
  /** Its items, best first. */
  readonly items: readonly LoopItem[];
}

const MOST_SKILL = 300;
const GLOVE_SKILL: Readonly<Record<GatheringGloves, number>> = { none: 0, skill2: 2, skill5: 5, lotus: 0 };
/** Seconds to gather once. */
const GATHER_SECONDS = 2;
/** An item in at least this percent of a node's gathers is what the node is picked for. */
const MAIN_YIELD_CHANCE = 50;
/** Finds after this many respawns are too few to count. */
const MOST_FINDS = 40;
const LAP_ROUNDS = 12;
/** WoW Forever's scarce materials: Frilled Lichen, Rosecap, Stranglevine, Pyrite, Bauxite, and Pitchblende. */
const SCARCE_ITEMS: ReadonlySet<number> = new Set([249_399, 249_424, 249_274, 249_391, 249_425, 249_426]);
/** How much likelier each rank of Bountiful Harvest makes scarce materials. */
const HARVEST_BONUS = 0.2;
/** Death Lotus from any herb in Mount Hyjal with Lotus Claw. 7% of the Demonsage gathers on record had one. */
const DEATH_LOTUS = { itemId: 248_822, zoneId: 616, perNode: 0.07 };

const clamp = (value: number): number => Math.max(0, Math.min(1, value));

/** Counts the nodes found an hour in a pool that keeps one node up. */
const countFinds = ({ shareInSight, respawnSeconds }: Pick<Patch, 'shareInSight' | 'respawnSeconds'>, lapSeconds: number, layerSwaps: number): number => {
  const layerSeconds = HOUR / (layerSwaps + 1);
  let finds = 0;
  /** The chance that the next node is in sight, and every one before it was. */
  let chance = shareInSight;
  for (let find = 1; (find - 1) * respawnSeconds < layerSeconds && find < MOST_FINDS; find += 1) {
    // The nth find comes after n - 1 respawns, and after n waits of about half a lap for the gatherer to pass.
    const waitSeconds = (find - 1) * respawnSeconds + (find * lapSeconds) / 2;
    finds += chance * clamp(0.5 + (layerSeconds - waitSeconds) / (Math.sqrt(find) * lapSeconds));
    chance *= shareInSight;
  }
  return finds * (layerSwaps + 1);
};

/** How long a lap takes and what it finds. The more it finds, the more stops, and the longer the lap. */
const calculateLapPace = (rideSeconds: number, patches: readonly Patch[], layerSwaps: number): LapPace => {
  let lapSeconds = rideSeconds + sumBy(patches, (patch) => patch.nodesUp * patch.shareInSight * patch.secondsPerNode);
  let nodesPerHour: readonly number[] = [];
  for (let round = 0; round < LAP_ROUNDS; round += 1) {
    nodesPerHour = patches.map((patch) => patch.nodesUp * countFinds(patch, lapSeconds, layerSwaps));
    const stopSeconds = patches.reduce((total, patch, index) => total + (nodesPerHour[index] ?? 0) * patch.secondsPerNode, 0);
    lapSeconds = (lapSeconds + rideSeconds + (stopSeconds * lapSeconds) / HOUR) / 2;
  }
  return { lapSeconds, nodesPerHour };
};

/** The skill with gloves, which can go over the most that a character can learn. */
const findSkill = ({ skill, gloves }: GatherSettings): number => Math.min(MOST_SKILL, Math.max(1, Math.round(skill))) + GLOVE_SKILL[gloves];

/** The combinations of settings that fit, one for each number of layer swaps in the index, or none under the lowest skill. */
const findCombinations = (index: LoopIndex, settings: GatherSettings): readonly number[] => {
  const speed = index.speeds.indexOf(settings.speed);
  const skill = index.skills.findLastIndex((step) => step <= findSkill(settings));
  if (speed < 0 || skill < 0) return [];
  return index.layerSwaps.map((_, swaps) => ((swaps * index.speeds.length + speed) * index.falls.length + settings.fall) * index.skills.length + skill);
};

const describePatch = (pool: LoopPool, node: LoopNode, settings: GatherSettings): Patch => ({
  nodesUp: pool.nodesUp,
  shareInSight: pool.shareInSight,
  respawnSeconds: node.respawnSeconds,
  secondsPerNode: pool.detourSeconds + GATHER_SECONDS * node.gathers + findRemountSeconds(settings.speed) + pool.mobHealth / settings.damagePerSecond,
});

/** What an hour on a loop gives with this many layer swaps. */
const rideLoop = (loop: LoopSummary, index: LoopIndex, settings: GatherSettings, layerSwaps: number): LoopHour => {
  const pools = loop.pools.flatMap((pool) => {
    const node = index.types.get(pool.nodeId);
    return node ? [{ pool, node }] : [];
  });
  const rideSeconds = Math.max(1, loop.rideSeconds + loop.mobHealth * (1 / settings.damagePerSecond - 1 / index.damagePerSecond));
  const pace = calculateLapPace(rideSeconds, pools.map(({ pool, node }) => describePatch(pool, node, settings)), layerSwaps);
  const finds = pools.map((entry, position) => ({ ...entry, nodes: pace.nodesPerHour[position] ?? 0 }));
  const unitsPerHour = new Map<number, number>();
  const nodesPerHour = new Map<number, number>();
  for (const { node, nodes } of finds) {
    for (const { itemId, chance, units } of node.yields) {
      addTo(unitsPerHour, itemId, nodes * units * node.gathers);
      if (chance >= MAIN_YIELD_CHANCE) addTo(nodesPerHour, itemId, nodes);
    }
  }
  const lapsPerHour = HOUR / pace.lapSeconds;
  return {
    loop,
    layerSwaps,
    lapSeconds: pace.lapSeconds,
    rideSeconds,
    nodesPerLap: sumBy(finds, ({ nodes }) => nodes) / lapsPerHour,
    mobHealthPerLap: loop.mobHealth + sumBy(finds, ({ pool, nodes }) => nodes * pool.mobHealth) / lapsPerHour,
    unitsPerHour,
    nodesPerHour,
  };
};

/** What an hour on a loop is worth, item by item. */
const priceItems = (zoneId: number, hour: LoopHour, book: PriceBook, settings: GatherSettings): LoopItem[] => {
  const units = [...hour.unitsPerHour].map(([itemId, found]): [number, number] =>
    [itemId, SCARCE_ITEMS.has(itemId) ? found * (1 + HARVEST_BONUS * settings.bountifulHarvest) : found]);
  const findsLotus = settings.profession === 'herbalism' && settings.gloves === 'lotus' && zoneId === DEATH_LOTUS.zoneId;
  const lotus: [number, number][] = findsLotus ? [[DEATH_LOTUS.itemId, ((hour.nodesPerLap * HOUR) / hour.lapSeconds) * DEATH_LOTUS.perNode]] : [];
  return [...units, ...lotus]
    .map(([itemId, unitsPerHour]) => ({ itemId, unitsPerHour, copperPerHour: unitsPerHour * findUnitPrice(book, itemId) }))
    .toSorted((first, second) => second.copperPerHour - first.copperPerHour);
};

/**
 * The loop of a zone that earns the most, of those that fit the settings, with as many layer swaps as pay. On a long loop
 * a swap can cost more than it brings.
 */
const findBestLoop = (zoneId: number, zone: ZoneLoops, index: LoopIndex, book: PriceBook, settings: GatherSettings): GatherLoop | null => {
  const loopIndexes = new Set(findCombinations(index, settings).map((combination) => zone.combos[combination] ?? -1));
  const swaps = LAYER_SWAP_CHOICES.filter((choice) => choice <= settings.layerSwaps);
  const candidates = [...loopIndexes].flatMap((loopIndex) => {
    const loop = zone.loops[loopIndex];
    if (!loop) return [];
    return swaps.map((layerSwaps): GatherLoop => {
      const hour = rideLoop(loop, index, settings, layerSwaps);
      const items = priceItems(zoneId, hour, book, settings);
      return { zoneId, name: zone.name, loopIndex, hour, items, copperPerHour: sumBy(items, (item) => item.copperPerHour) };
    });
  });
  return candidates.reduce<GatherLoop | null>((best, loop) => (loop.copperPerHour > (best?.copperPerHour ?? 0) ? loop : best), null);
};

/** The best loop of every zone where the settings find something, or an empty list under the lowest skill. */
const findBestLoops = (index: LoopIndex, book: PriceBook, settings: GatherSettings): GatherLoop[] =>
  [...index.zones].flatMap(([zoneId, zone]) => findBestLoop(zoneId, zone, index, book, settings) ?? []);

export { GATHER_SECONDS, calculateLapPace, countFinds, findBestLoops, findCombinations, findSkill };
export type { GatherLoop, GatherSettings, GatheringGloves, LapPace, LoopHour, LoopItem, Patch };
