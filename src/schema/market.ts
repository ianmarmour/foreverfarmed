import { z } from 'zod';
import { createTable } from './codec.ts';

/** The side whose auction house it is. */
type Faction = 'alliance' | 'horde' | 'neutral';

/** One auction house. */
interface House {
  /** The region and ID, such as `us-110`. */
  readonly key: string;
  readonly region: string;
  readonly id: number;
  readonly faction: Faction;
  readonly group: string;
  readonly ruleset: string;
  /** When Blizzard published its auctions, in Unix seconds. */
  readonly ts: number;
  /** How many different items are listed. */
  readonly items: number;
}

/** A group of similar items. */
interface Category {
  readonly key: string;
  readonly label: string;
  /** Whether its items are worth farming. */
  readonly farm: boolean;
}

/** `meta.json`: the auction houses, the item categories, and when the data was made. */
interface Meta {
  /** When the data was made, in Unix seconds. */
  readonly generated: number;
  readonly houses: readonly House[];
  readonly categories: readonly Category[];
  /** The loot tables that the data was made with. */
  readonly loot: { readonly build: string; readonly hash: string; readonly kills: number };
}

/** What one item sells for on one auction house. Prices are in copper. */
interface Listing {
  readonly itemId: number;
  /** The average of the cheapest 15% of units listed. */
  readonly price: number | null;
  readonly lowestPrice: number | null;
  readonly unitsListed: number;
  /** Percent that the price changed in 24 hours. */
  readonly change: number | null;
  readonly unitsSoldPerDay: number;
  /** Copper that changes hands for it in a day. */
  readonly tradedPerDay: number;
  /** Its price at each of the house's `historyTimes`. */
  readonly priceHistory: readonly (number | null)[];
  readonly listedHistory: readonly number[];
  /** When it was last listed, in Unix seconds, for an item that is not listed now. */
  readonly lastSeen: number | null;
}

/** An item that drops and how often. */
interface DropChance {
  readonly itemId: number;
  /** Percent of kills that give it. */
  readonly chance: number;
}

/** What 100 kills of a mob earn on one auction house, in copper. */
interface KillValue {
  readonly total: number;
  /** The part of `total` that comes from auctions. */
  readonly fromAuctions: number;
  /** The drops that earn the most on the auction house. */
  readonly topDrops: readonly DropChance[];
}

/** What a mob is worth on one auction house. */
interface MobValue {
  readonly mobId: number;
  readonly loot: KillValue;
  /** What skinning every corpse adds, with the best drops of loot and skins together. */
  readonly skinning: KillValue | null;
}

/** A mob whose gold rests on one unusual drop. */
interface ValueWarning {
  /** For a spike, how many times its usual value a mob is worth. For a slow seller, percent of its gold. */
  readonly amount: number;
  /** The drop that matters most. */
  readonly itemId: number;
}

/** `h/<key>.json`: the prices of one auction house. */
interface HouseMarket {
  /** When Blizzard published these auctions, in Unix seconds. */
  readonly time: number;
  /** When the auctions that `change` compares with were published. */
  readonly comparedTime: number;
  /** Hours of sales that the daily amounts come from. */
  readonly salesHours: number;
  readonly historyTimes: readonly number[];
  readonly listings: readonly Listing[];
  readonly mobValues: readonly MobValue[];
  /** Mobs worth far more than usual, by mob ID. */
  readonly spikes: ReadonlyMap<number, ValueWarning>;
  /** Mobs whose gold is mostly drops that sell slowly, by mob ID. */
  readonly slowSellers: ReadonlyMap<number, ValueWarning>;
  /** The hash of the loot tables that `mobValues` were made with. */
  readonly lootHash: string;
}

const houseSchema = z.strictObject({
  key: z.string(),
  region: z.string(),
  id: z.number(),
  faction: z.enum(['alliance', 'horde', 'neutral']),
  group: z.string(),
  ruleset: z.string(),
  ts: z.number(),
  items: z.number(),
});

/** `loot/categories.json`: the item categories. */
const categoriesSchema = z.array(z.strictObject({ key: z.string(), label: z.string(), farm: z.boolean() }));

/** `meta.json`. */
const metaSchema = z.strictObject({
  generated: z.number(),
  houses: z.array(houseSchema),
  categories: categoriesSchema,
  loot: z.strictObject({ build: z.string(), hash: z.string(), kills: z.number() }),
});

const storedListing = z.tuple([
  z.number(), // item ID
  z.number().nullable(), // price
  z.number().nullable(), // lowest price
  z.number(), // units listed
  z.number().nullable(), // change in percent
  z.number(), // units sold a day
  z.number(), // copper traded a day
  z.array(z.number().nullable()), // price history
  z.array(z.number()), // listed history
  z.number().nullable(), // last seen
]);
const listingSchema = z.codec(storedListing, z.custom<Listing>(), {
  decode: ([itemId, price, lowestPrice, unitsListed, change, unitsSoldPerDay, tradedPerDay, priceHistory, listedHistory, lastSeen]): Listing => ({
    itemId,
    price,
    lowestPrice,
    unitsListed,
    change,
    unitsSoldPerDay,
    tradedPerDay,
    priceHistory,
    listedHistory,
    lastSeen,
  }),
  encode: (listing): z.output<typeof storedListing> => [
    listing.itemId,
    listing.price,
    listing.lowestPrice,
    listing.unitsListed,
    listing.change,
    listing.unitsSoldPerDay,
    listing.tradedPerDay,
    [...listing.priceHistory],
    [...listing.listedHistory],
    listing.lastSeen,
  ],
});

const storedChance = z.tuple([z.number(), z.number()]);
const chanceSchema = z.codec(storedChance, z.custom<DropChance>(), {
  decode: ([itemId, chance]): DropChance => ({ itemId, chance }),
  encode: ({ itemId, chance }): z.output<typeof storedChance> => [itemId, chance],
});

const lootColumns = [z.number(), z.number(), z.number(), z.array(chanceSchema)] as const;
const storedMobValue = z.union([z.tuple([...lootColumns]), z.tuple([...lootColumns, z.number(), z.number(), z.array(chanceSchema)])]);
const mobValueSchema = z.codec(storedMobValue, z.custom<MobValue>(), {
  decode: (stored): MobValue => {
    const [mobId, total, fromAuctions, topDrops] = stored;
    const skinning = stored.length === 7 ? { total: stored[4], fromAuctions: stored[5], topDrops: stored[6] } : null;
    return { mobId, loot: { total, fromAuctions, topDrops }, skinning };
  },
  encode: ({ mobId, loot, skinning }): z.output<typeof storedMobValue> =>
    skinning
      ? [mobId, loot.total, loot.fromAuctions, [...loot.topDrops], skinning.total, skinning.fromAuctions, [...skinning.topDrops]]
      : [mobId, loot.total, loot.fromAuctions, [...loot.topDrops]],
});

const storedWarning = z.tuple([z.number(), z.number()]);
const warningSchema = z.codec(storedWarning, z.custom<ValueWarning>(), {
  decode: ([amount, itemId]): ValueWarning => ({ amount, itemId }),
  encode: ({ amount, itemId }): z.output<typeof storedWarning> => [amount, itemId],
});

const storedMarket = z.strictObject({
  ts: z.number(),
  refTs: z.number(),
  flowHours: z.number(),
  spark: z.array(z.number()),
  rows: z.array(listingSchema),
  mobs: z.array(mobValueSchema),
  spikes: createTable(warningSchema),
  thin: createTable(warningSchema),
  loot: z.string(),
});
/** `h/<key>.json`. */
const houseMarketSchema = z.codec(storedMarket, z.custom<HouseMarket>(), {
  decode: ({ ts, refTs, flowHours, spark, rows, mobs, spikes, thin, loot }): HouseMarket => ({
    time: ts,
    comparedTime: refTs,
    salesHours: flowHours,
    historyTimes: spark,
    listings: rows,
    mobValues: mobs,
    spikes,
    slowSellers: thin,
    lootHash: loot,
  }),
  encode: (market): z.output<typeof storedMarket> => ({
    ts: market.time,
    refTs: market.comparedTime,
    flowHours: market.salesHours,
    spark: [...market.historyTimes],
    rows: [...market.listings],
    mobs: [...market.mobValues],
    spikes: market.spikes,
    thin: market.slowSellers,
    loot: market.lootHash,
  }),
});

export { categoriesSchema, houseMarketSchema, metaSchema };
export type { Category, DropChance, Faction, House, HouseMarket, KillValue, Listing, Meta, MobValue, ValueWarning };
