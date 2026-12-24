// The auctions of one house at one moment, and what sold between two of them.
import { z } from 'zod';

/** One stack for sale. */
interface Auction {
  readonly id: number;
  readonly itemId: number;
  readonly units: number;
  /** Copper for one unit, or 0 for an auction without a buyout. */
  readonly unitPrice: number;
  /** Whether it ends within half an hour. */
  readonly isExpiring: boolean;
}

/** Auctions by ID. */
type Snapshot = ReadonlyMap<number, Auction>;

/** What an item is offered for. Prices are in copper. */
interface ItemPrice {
  /** The average of the cheapest 15% of units. */
  readonly average: number;
  readonly lowest: number;
  readonly unitsListed: number;
}

/** What sold of an item. */
interface Sale {
  readonly units: number;
  /** Copper paid for them. */
  readonly traded: number;
}

/** The part of the units on offer that sets an item's price. */
const CHEAPEST_SHARE = 0.15;

/** Blizzard's list of auctions. A stackable item has a unit price, and any other has a buyout for the stack. */
const auctionListSchema = z.object({
  auctions: z
    .array(
      z.object({
        id: z.number(),
        item: z.object({ id: z.number() }),
        quantity: z.number().default(1),
        unit_price: z.number().optional(),
        buyout: z.number().default(0),
        time_left: z.string().optional(),
      }),
    )
    .optional(),
});

const createSnapshot = (listed: z.output<typeof auctionListSchema>['auctions'] = []): Snapshot =>
  new Map(
    listed.map(({ id, item, quantity, unit_price: unitPrice, buyout, time_left: timeLeft }) => [
      id,
      { id, itemId: item.id, units: quantity, unitPrice: unitPrice ?? buyout / quantity, isExpiring: timeLeft === 'SHORT' },
    ]),
  );

/** The average price of the first units of these offers. */
const averageFirst = (offers: readonly Auction[], wantedUnits: number): number => {
  let total = 0;
  let taken = 0;
  for (const { unitPrice, units } of offers) {
    const share = Math.min(units, wantedUnits - taken);
    total += share * unitPrice;
    taken += share;
    if (taken >= wantedUnits) break;
  }
  return total / taken;
};

const findPrices = (snapshot: Snapshot): ReadonlyMap<number, ItemPrice> => {
  const priced = [...snapshot.values()].filter(({ unitPrice }) => unitPrice > 0);
  const prices = [...Map.groupBy(priced, ({ itemId }) => itemId)].map(([itemId, auctions]): [number, ItemPrice] => {
    const offers = auctions.toSorted((first, second) => first.unitPrice - second.unitPrice);
    const unitsListed = offers.reduce((total, { units }) => total + units, 0);
    const average = averageFirst(offers, Math.max(1, Math.ceil(unitsListed * CHEAPEST_SHARE)));
    return [itemId, { average: Math.round(average), lowest: Math.round(offers[0]?.unitPrice ?? 0), unitsListed }];
  });
  return new Map(prices);
};

/**
 * Whether somebody bought an auction that is gone. The auction house sells the cheapest units first, so one that cost no more
 * than the cheapest left was bought, and a dearer one was cancelled. One about to end may have run out, unless it was cheaper.
 */
const isBought = ({ unitPrice, isExpiring }: Auction, lowestLeft: number | undefined): boolean => {
  if (isExpiring) return lowestLeft !== undefined && unitPrice < lowestLeft;
  return lowestLeft === undefined || unitPrice <= lowestLeft;
};

/** What sold between two snapshots, by item ID. A stack that shrank was bought in part. */
const findSales = (previous: Snapshot, current: Snapshot, prices: ReadonlyMap<number, ItemPrice>): ReadonlyMap<number, Sale> => {
  const sales = new Map<number, Sale>();
  for (const auction of previous.values()) {
    const { id, itemId, unitPrice } = auction;
    const left = current.get(id);
    if (unitPrice === 0 || (!left && !isBought(auction, prices.get(itemId)?.lowest))) continue;
    const bought = auction.units - (left?.units ?? 0);
    if (bought <= 0) continue;
    const { units, traded } = sales.get(itemId) ?? { units: 0, traded: 0 };
    sales.set(itemId, { units: units + bought, traded: traded + bought * unitPrice });
  }
  return sales;
};

const storedSnapshot = z.strictObject({
  ts: z.number(),
  a: z.array(z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()])), // auction ID, item ID, units, unit price, 1 when expiring
});

/** A snapshot kept for the next run. */
interface SavedSnapshot {
  /** When Blizzard published it, in Unix seconds. */
  readonly time: number;
  readonly auctions: Snapshot;
}

/** `state/<house>/prev.json.gz`. */
const savedSnapshotSchema = z.codec(storedSnapshot, z.custom<SavedSnapshot>(), {
  decode: ({ ts, a }): SavedSnapshot => ({
    time: ts,
    auctions: new Map(a.map(([id, itemId, units, unitPrice, expiring]) => [id, { id, itemId, units, unitPrice, isExpiring: expiring === 1 }])),
  }),
  encode: ({ time, auctions }): z.output<typeof storedSnapshot> => ({
    ts: time,
    a: [...auctions.values()].map(({ id, itemId, units, unitPrice, isExpiring }) => [id, itemId, units, unitPrice, isExpiring ? 1 : 0]),
  }),
});

export { auctionListSchema, createSnapshot, findPrices, findSales, savedSnapshotSchema };
export type { Auction, ItemPrice, Sale, Snapshot };
