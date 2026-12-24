import { describe, expect, it } from 'vitest';
import { EMPTY_HISTORY, type MarketHistory, type MarketUpdate, createMarket, extendHistory, marketHistorySchema } from './history.ts';
import type { ItemPrice } from './snapshot.ts';

const HOUR = 3600;
const CLOTH = 14_047;
const HERB = 765;

const createPrice = (average: number): ItemPrice => ({ average, lowest: average, unitsListed: 10 });

const createUpdate = (hour: number, itemIds: readonly number[] = [CLOTH], average = 100): MarketUpdate => ({
  time: hour * HOUR,
  prices: new Map(itemIds.map((itemId) => [itemId, createPrice(average)])),
  sales: hour === 0 ? null : new Map([[CLOTH, { units: 2, traded: 200.4 }]]),
});

const createHistory = (updates: readonly MarketUpdate[]): MarketHistory => updates.reduce(extendHistory, EMPTY_HISTORY);
const countHours = (hours: number): readonly number[] => Array.from({ length: hours }, (_, hour) => hour);

describe('extendHistory', () => {
  it('fills in the snapshots before an item was first listed', () => {
    const { items } = createHistory([createUpdate(0), createUpdate(1), createUpdate(2, [CLOTH, HERB])]);

    expect(items.get(HERB)).toEqual({ prices: [null, null, 100], unitsListed: [0, 0, 10], unitsSold: [0, 0, 0], traded: [0, 0, 0] });
    expect(items.get(CLOTH)?.traded).toEqual([0, 200, 200]);
  });

  it('keeps two days', () => {
    const { times, items } = createHistory(countHours(50).map((hour) => createUpdate(hour)));

    expect(times).toHaveLength(48);
    expect(times[0]).toBe(2 * HOUR);
    expect(items.get(CLOTH)?.prices).toHaveLength(48);
  });

  it('forgets an item two days after it was last listed', () => {
    const updates = countHours(49).map((hour) => createUpdate(hour, hour === 0 ? [CLOTH, HERB] : [CLOTH]));

    expect(createHistory(updates.slice(0, 48)).items.has(HERB)).toBe(true);
    expect(createHistory(updates).items.has(HERB)).toBe(false);
  });

  it('remembers when an item was last listed until it is back', () => {
    const gone = createHistory([createUpdate(0, [CLOTH, HERB]), createUpdate(1, [CLOTH, HERB]), createUpdate(2), createUpdate(3)]);

    expect(gone.lastSeen).toEqual(new Map([[HERB, HOUR]]));
    expect(extendHistory(gone, createUpdate(4, [CLOTH, HERB])).lastSeen.size).toBe(0);
  });
});

describe('createMarket', () => {
  it('scales sales to a day from the second snapshot on', () => {
    const { salesHours, listings } = createMarket(createHistory(countHours(13).map((hour) => createUpdate(hour))), createUpdate(12).prices);

    expect(salesHours).toBe(12);
    expect(listings[0]).toMatchObject({ itemId: CLOTH, unitsSoldPerDay: 48, tradedPerDay: 4800, price: 100, unitsListed: 10 });
  });

  it('counts the sales of the last day only', () => {
    const { salesHours, listings } = createMarket(createHistory(countHours(40).map((hour) => createUpdate(hour))), new Map());

    expect(salesHours).toBe(25);
    expect(listings[0]?.unitsSoldPerDay).toBe(48);
  });

  it('compares the price with the one a day before', () => {
    const updates = countHours(30).map((hour) => createUpdate(hour, [CLOTH], hour < 10 ? 100 : 125));
    const { comparedTime, listings } = createMarket(createHistory(updates), createUpdate(29, [CLOTH], 125).prices);

    expect(comparedTime).toBe(5 * HOUR);
    expect(listings[0]?.change).toBe(25);
  });

  it('knows no change or sales from one snapshot', () => {
    const { salesHours, listings } = createMarket(createHistory([createUpdate(0)]), createUpdate(0).prices);

    expect(salesHours).toBe(0);
    expect(listings[0]).toMatchObject({ change: null, unitsSoldPerDay: 0 });
  });

  it('lists an item that is gone without a price', () => {
    const history = createHistory([createUpdate(0, [CLOTH, HERB]), createUpdate(1)]);

    expect(createMarket(history, createUpdate(1).prices).listings[0]).toMatchObject({ itemId: HERB, price: null, unitsListed: 0, lastSeen: 0 });
  });
});

describe('marketHistorySchema', () => {
  it.each([{}, { first: 5 }])('stores %o as it was', (first) => {
    const stored = { ts: [5, 6], items: { 765: [[null, 3], [0, 1], [0, 0], [0, 0]] }, gone: { 14047: 5 }, ...first };

    expect(marketHistorySchema.encode(marketHistorySchema.parse(stored))).toEqual(stored);
  });
});
