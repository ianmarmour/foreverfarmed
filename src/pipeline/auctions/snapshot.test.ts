import { describe, expect, it } from 'vitest';
import { type Auction, createSnapshot, findPrices, findSales, savedSnapshotSchema } from './snapshot.ts';

const CLOTH = 14_047;

const createAuctions = (...auctions: Partial<Auction>[]): ReadonlyMap<number, Auction> =>
  new Map(auctions.map((auction, index) => [auction.id ?? index, { id: index, itemId: CLOTH, units: 10, unitPrice: 100, isExpiring: false, ...auction }]));

describe('createSnapshot', () => {
  it('works out the unit price of a stack from its buyout', () => {
    const [stack, commodity, bidOnly] = [
      ...createSnapshot([
        { id: 1, item: { id: CLOTH }, quantity: 20, buyout: 5000, time_left: 'SHORT' },
        { id: 2, item: { id: CLOTH }, quantity: 5, buyout: 0, unit_price: 90, time_left: 'LONG' },
        { id: 3, item: { id: CLOTH }, quantity: 1, buyout: 0 },
      ]).values(),
    ];

    expect(stack).toEqual({ id: 1, itemId: CLOTH, units: 20, unitPrice: 250, isExpiring: true });
    expect(commodity).toMatchObject({ unitPrice: 90, isExpiring: false });
    expect(bidOnly?.unitPrice).toBe(0);
  });

  it('is empty for a house without a list', () => {
    expect(createSnapshot().size).toBe(0);
  });
});

describe('findPrices', () => {
  it('averages the cheapest 15% of units', () => {
    const prices = findPrices(createAuctions({ units: 80, unitPrice: 500 }, { units: 5, unitPrice: 100 }, { units: 15, unitPrice: 200 }));

    expect(prices.get(CLOTH)).toEqual({ average: Math.round((5 * 100 + 10 * 200) / 15), lowest: 100, unitsListed: 100 });
  });

  it('leaves out auctions without a buyout', () => {
    expect(findPrices(createAuctions({ unitPrice: 0 })).has(CLOTH)).toBe(false);
  });
});

describe('findSales', () => {
  const findUnits = (before: Partial<Auction>[], after: Partial<Auction>[]): number => {
    const current = createAuctions(...after);
    return findSales(createAuctions(...before), current, findPrices(current)).get(CLOTH)?.units ?? 0;
  };

  it('counts the units that a stack lost', () => {
    expect(findUnits([{ id: 1, units: 10 }], [{ id: 1, units: 4 }])).toBe(6);
  });

  it('counts an auction that is gone when nothing cheaper is left', () => {
    expect(findUnits([{ id: 1 }, { id: 2, unitPrice: 150 }], [{ id: 2, unitPrice: 150 }])).toBe(10);
    expect(findUnits([{ id: 1 }], [])).toBe(10);
  });

  it('takes a dearer auction that is gone as cancelled', () => {
    expect(findUnits([{ id: 1, unitPrice: 200 }, { id: 2 }], [{ id: 2 }])).toBe(0);
  });

  it('counts an auction about to end only when it was the cheapest', () => {
    expect(findUnits([{ id: 1, isExpiring: true }, { id: 2 }], [{ id: 2 }])).toBe(0);
    expect(findUnits([{ id: 1, isExpiring: true }], [])).toBe(0);
    expect(findUnits([{ id: 1, unitPrice: 50, isExpiring: true }, { id: 2 }], [{ id: 2 }])).toBe(10);
  });

  it('adds up what buyers paid', () => {
    const sales = findSales(createAuctions({ id: 1 }, { id: 2, unitPrice: 50, units: 2 }), new Map(), new Map());

    expect(sales.get(CLOTH)).toEqual({ units: 12, traded: 1100 });
  });
});

describe('savedSnapshotSchema', () => {
  it('stores an auction as five numbers', () => {
    const stored = { ts: 100, a: [[7, CLOTH, 20, 250, 1], [8, CLOTH, 1, 0, 0]] };

    expect(savedSnapshotSchema.encode(savedSnapshotSchema.parse(stored))).toEqual(stored);
  });
});
