import { z } from 'zod';
import { createTable, createWord } from './codec.ts';

/** A gathering profession. */
type Profession = 'herbalism' | 'mining';

/** How likely each amount is when a gather's yield is a roll. */
interface AmountRoll {
  /** The least that a gather gives. */
  readonly least: number;
  /** Percent of gathers that give the least amount, then one more, and so on. */
  readonly chances: readonly number[];
}

/** An item that a node gives. */
interface NodeYield {
  readonly itemId: number;
  /** Percent of gathers that give it. */
  readonly chance: number;
  /** Units a gather gives on average, over all gathers. */
  readonly units: number;
  readonly amounts: AmountRoll | null;
}

/** A kind of plant or vein. */
interface NodeType {
  readonly name: string;
  readonly profession: Profession;
  /** The profession skill it needs. */
  readonly skill: number;
  readonly yields: readonly NodeYield[];
  readonly respawnSeconds: number;
  /** Gathers a node gives before it is gone, on average. */
  readonly gathers: number;
}

/** A spot where nodes grow, in percent of the zone map. */
interface NodeSite {
  readonly x: number;
  readonly y: number;
  /** The kinds of node that can grow there. */
  readonly nodeIds: readonly number[];
  /** Its height in world yards. */
  readonly height: number | null;
}

/** Every node site of one zone. */
interface ZoneNodes {
  /** The game map that the zone is on. */
  readonly mapId: number;
  /** The zone map's edges in world yards: north to south first, then west to east. */
  readonly box: readonly [number, number, number, number];
  readonly sites: readonly NodeSite[];
  /** The share of a node's sites that are up at once, by node ID. */
  readonly shareUp: ReadonlyMap<number, number>;
  /** The spawn pool of each of a node's sites, by node ID, for nodes with several pools. */
  readonly pools: ReadonlyMap<number, readonly number[]> | null;
}

/** `nodes.json`: every plant and vein, and where they grow. */
interface NodeCatalog {
  readonly types: ReadonlyMap<number, NodeType>;
  /** The zones by zone ID. */
  readonly zones: ReadonlyMap<number, ZoneNodes>;
}

const storedYield = z.union([z.tuple([z.number(), z.number(), z.number()]), z.tuple([z.number(), z.number(), z.number(), z.array(z.number()).min(1)])]);
const nodeYieldSchema = z.codec(storedYield, z.custom<NodeYield>(), {
  decode: ([itemId, chance, units, roll]): NodeYield => {
    const [least, ...chances] = roll ?? [];
    return { itemId, chance, units, amounts: least === undefined ? null : { least, chances } };
  },
  encode: ({ itemId, chance, units, amounts }): z.output<typeof storedYield> =>
    amounts ? [itemId, chance, units, [amounts.least, ...amounts.chances]] : [itemId, chance, units],
});

const professionSchema = createWord([['h', 'herbalism'], ['o', 'mining']]);
const storedType = z.tuple([z.string(), professionSchema, z.number(), z.array(nodeYieldSchema), z.number(), z.number()]);
const nodeTypeSchema = z.codec(storedType, z.custom<NodeType>(), {
  decode: ([name, profession, skill, yields, respawnSeconds, gathers]): NodeType => ({ name, profession, skill, yields, respawnSeconds, gathers }),
  encode: (type): z.output<typeof storedType> => [type.name, type.profession, type.skill, [...type.yields], type.respawnSeconds, type.gathers],
});

const siteColumns = [z.number(), z.number(), z.array(z.number())] as const;
const storedSite = z.union([z.tuple([...siteColumns]), z.tuple([...siteColumns, z.number()])]);
const siteSchema = z.codec(storedSite, z.custom<NodeSite>(), {
  decode: ([x, y, nodeIds, height]): NodeSite => ({ x, y, nodeIds, height: height ?? null }),
  encode: ({ x, y, nodeIds, height }): z.output<typeof storedSite> => (height === null ? [x, y, [...nodeIds]] : [x, y, [...nodeIds], height]),
});

const storedZone = z.strictObject({
  map: z.number(),
  box: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  sites: z.array(siteSchema),
  up: createTable(z.number()),
  pools: createTable(z.array(z.number())).optional(),
});
const zoneNodesSchema = z.codec(storedZone, z.custom<ZoneNodes>(), {
  decode: ({ map, box, sites, up, pools }): ZoneNodes => ({ mapId: map, box, sites, shareUp: up, pools: pools ?? null }),
  encode: ({ mapId, box, sites, shareUp, pools }): z.output<typeof storedZone> => ({
    map: mapId,
    box: [...box],
    sites: [...sites],
    up: shareUp,
    ...(pools ? { pools: new Map([...pools].map(([id, ofSite]) => [id, [...ofSite]])) } : {}),
  }),
});

/** `nodes.json`. */
const nodeCatalogSchema = z.strictObject({ types: createTable(nodeTypeSchema), zones: createTable(zoneNodesSchema) });

export { nodeCatalogSchema, nodeYieldSchema };
export type { AmountRoll, NodeCatalog, NodeSite, NodeType, NodeYield, Profession, ZoneNodes };
