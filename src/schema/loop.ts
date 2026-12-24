import { z } from 'zod';
import { createTable } from './codec.ts';
import { type NodeYield, nodeYieldSchema } from './gathering.ts';

/** How far a gatherer drops off a cliff to save time. */
type FallSetting = 'None' | 'Half Health' | '90% of Health';

/** What an hour on a loop is worked out from, for one kind of node. */
interface LoopNode {
  readonly yields: readonly NodeYield[];
  readonly respawnSeconds: number;
  /** Gathers a node gives before it is gone, on average. */
  readonly gathers: number;
}

/** Nodes of one kind that share a spawn pool, as seen from a loop. */
interface LoopPool {
  readonly nodeId: number;
  /** How many nodes the pool keeps up. */
  readonly nodesUp: number;
  /** The share of its sites that the loop passes. */
  readonly shareInSight: number;
  /** The health of the mobs fought at one of its nodes. */
  readonly mobHealth: number;
  /** Seconds it takes to leave the loop for one of its nodes and come back. */
  readonly detourSeconds: number;
}

/** A loop, without the line it follows. */
interface LoopSummary {
  /** Seconds a lap takes to ride, with fights on the way at the index's damage. */
  readonly rideSeconds: number;
  readonly sitesInSight: number;
  /** The highest skill that a node on it needs. */
  readonly skill: number;
  /** The health of the mobs fought on the way. */
  readonly mobHealth: number;
  readonly pools: readonly LoopPool[];
}

/** The loops of one zone. */
interface ZoneLoops {
  readonly name: string;
  /** The loop of each combination of settings, as an index in `loops`, or -1 for none. */
  readonly combos: readonly number[];
  readonly loops: readonly LoopSummary[];
}

/**
 * `routes/index.json` and `routes/ore/index.json`: the best loop of every zone for each combination of settings. A
 * combination's number is `((layerSwap * speeds + speed) * falls + fall) * skills + skill`, from the index of each setting.
 */
interface LoopIndex {
  /** When the loops were made, in Unix seconds. */
  readonly built: number;
  /** Yards from a loop at which a node still shows on the minimap. */
  readonly sight: number;
  readonly layerSwaps: readonly number[];
  readonly speeds: readonly number[];
  readonly falls: readonly FallSetting[];
  readonly skills: readonly number[];
  /** The damage a second that the riding times include fights at. */
  readonly damagePerSecond: number;
  readonly types: ReadonlyMap<number, LoopNode>;
  /** The zones by zone ID. */
  readonly zones: ReadonlyMap<number, ZoneLoops>;
}

/** One stop of a loop and the way to the next. */
interface LoopStop {
  /** The site's index in the zone's `sites`. */
  readonly site: number;
  /** Seconds spent on nodes on the way to the next stop. */
  readonly gatherSeconds: number;
  readonly rideSeconds: number;
  /** The line to the next stop: x and y in turn, in hundredths of a percent of the zone map. */
  readonly line: readonly number[];
}

/** The line of a loop. */
interface LoopPath {
  /** The sites that a gatherer rides to when a node is up. */
  readonly sitesInSight: readonly number[];
  readonly stops: readonly LoopStop[];
}

const storedNode = z.tuple([z.array(nodeYieldSchema), z.number(), z.number()]);
const loopNodeSchema = z.codec(storedNode, z.custom<LoopNode>(), {
  decode: ([yields, respawnSeconds, gathers]): LoopNode => ({ yields, respawnSeconds, gathers }),
  encode: ({ yields, respawnSeconds, gathers }): z.output<typeof storedNode> => [[...yields], respawnSeconds, gathers],
});

const storedPool = z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]);
const loopPoolSchema = z.codec(storedPool, z.custom<LoopPool>(), {
  decode: ([nodeId, nodesUp, shareInSight, mobHealth, detourSeconds]): LoopPool => ({ nodeId, nodesUp, shareInSight, mobHealth, detourSeconds }),
  encode: (pool): z.output<typeof storedPool> => [pool.nodeId, pool.nodesUp, pool.shareInSight, pool.mobHealth, pool.detourSeconds],
});

const storedSummary = z.tuple([z.number(), z.number(), z.number(), z.number(), z.array(loopPoolSchema)]);
const loopSummarySchema = z.codec(storedSummary, z.custom<LoopSummary>(), {
  decode: ([rideSeconds, sitesInSight, skill, mobHealth, pools]): LoopSummary => ({ rideSeconds, sitesInSight, skill, mobHealth, pools }),
  encode: (loop): z.output<typeof storedSummary> => [loop.rideSeconds, loop.sitesInSight, loop.skill, loop.mobHealth, [...loop.pools]],
});

const storedIndex = z.strictObject({
  built: z.number(),
  sight: z.number(),
  hops: z.array(z.number()),
  speeds: z.array(z.number()),
  falls: z.array(z.enum(['None', 'Half Health', '90% of Health'])),
  skills: z.array(z.number()),
  dps: z.number(),
  types: createTable(loopNodeSchema),
  zones: createTable(z.strictObject({ name: z.string(), combos: z.array(z.number()), loops: z.array(loopSummarySchema) })),
});
/** `routes/index.json` and `routes/ore/index.json`. */
const loopIndexSchema = z.codec(storedIndex, z.custom<LoopIndex>(), {
  decode: ({ hops, dps, ...index }): LoopIndex => ({ ...index, layerSwaps: hops, damagePerSecond: dps }),
  encode: ({ built, sight, layerSwaps, speeds, falls, skills, damagePerSecond, types, zones }): z.output<typeof storedIndex> => ({
    built,
    sight,
    hops: [...layerSwaps],
    speeds: [...speeds],
    falls: [...falls],
    skills: [...skills],
    dps: damagePerSecond,
    types,
    zones: new Map([...zones].map(([id, { name, combos, loops }]) => [id, { name, combos: [...combos], loops: [...loops] }])),
  }),
});

const storedStop = z.tuple([z.number(), z.number(), z.number(), z.array(z.number())]);
const loopStopSchema = z.codec(storedStop, z.custom<LoopStop>(), {
  decode: ([site, gatherSeconds, rideSeconds, line]): LoopStop => ({ site, gatherSeconds, rideSeconds, line }),
  encode: ({ site, gatherSeconds, rideSeconds, line }): z.output<typeof storedStop> => [site, gatherSeconds, rideSeconds, [...line]],
});

const storedPath = z.tuple([z.array(z.number()), z.array(loopStopSchema)]);
const loopPathSchema = z.codec(storedPath, z.custom<LoopPath>(), {
  decode: ([sitesInSight, stops]): LoopPath => ({ sitesInSight, stops }),
  encode: ({ sitesInSight, stops }): z.output<typeof storedPath> => [[...sitesInSight], [...stops]],
});
/** `routes/<zone>.json` and `routes/ore/<zone>.json`: the lines of a zone's loops, in the order of its `loops`. */
const loopPathsSchema = z.array(loopPathSchema);

export { loopIndexSchema, loopPathsSchema };
export type { FallSetting, LoopIndex, LoopNode, LoopPath, LoopPool, LoopStop, LoopSummary, ZoneLoops };
