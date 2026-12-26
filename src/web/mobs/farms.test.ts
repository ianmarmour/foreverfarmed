import type { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HouseMarket } from '../../schema/market.ts';
import { createDrop, createItem, createListing, createLootPool, createMob } from '../../../tst/samples.ts';
import { createQueryClient } from '../files/client.ts';
import { createHousePricesQuery, createPoolsQuery, itemsQuery, lootVersionQuery, metaQuery, mobsQuery, pullsQuery } from '../files/data.ts';
import { type FarmChoice, createFarmsQuery, createMarketQuery } from './farms.ts';

const HASH = 'loot-1';
const HOUSE = { key: 'eu-110', region: 'eu', id: 110, faction: 'alliance', group: 'A', ruleset: 'PvP', ts: 0, items: 1 } as const;
const ITEMS = new Map([[1, createItem({ vendorPrice: 1000 })], [2, createItem({ vendorPrice: 90_000 })]]);
const COMMON = createDrop({ itemId: 1, chance: 50, units: 0.5 });
const SCARCE = createDrop({ itemId: 2, chance: 1, units: 0.01 });
const MOBS = [createMob({ id: 1, topDrops: [COMMON, SCARCE] }), createMob({ id: 2, coin: 5000 })];
const CHOICE: FarmChoice = { damagePerSecond: 350, health: 5000, travelSpeed: 11.2, layerSwaps: 0, minimumChance: 0, includesSkinning: false };

const createPrices = (changes: Partial<HouseMarket> = {}): HouseMarket => ({
  time: 0,
  comparedTime: 0,
  salesHours: 24,
  historyTimes: [],
  listings: [createListing()],
  mobValues: [{ mobId: 1, loot: { total: 9_000_000, fromAuctions: 0, topDrops: [] }, skinning: null }],
  spikes: new Map([[1, { itemId: 1, amount: 4 }]]),
  slowSellers: new Map(),
  lootHash: HASH,
  ...changes,
});

const META = { generated: 0, houses: [HOUSE], categories: [], loot: { build: '1', hash: HASH, kills: 0 } };

/** A cache that has the loot tables, and the prices of the only auction house. */
const createClient = (changes?: Partial<HouseMarket>): QueryClient => {
  const client = createQueryClient();
  client.setQueryData(metaQuery.queryKey, META);
  client.setQueryData(lootVersionQuery.queryKey, { hash: HASH, build: '1', builtAt: 0, pools: 1, forever: { kills: 0, mobs: 0, submissions: 0, recordedUntil: 0 }, sources: [] });
  client.setQueryData(itemsQuery.queryKey, ITEMS);
  client.setQueryData(mobsQuery.queryKey, new Map(MOBS.map((mob) => [mob.id, mob])));
  client.setQueryData(pullsQuery.queryKey, { fighters: new Map(), pulls: new Map() });
  client.setQueryData(createHousePricesQuery(HOUSE.key).queryKey, createPrices(changes));
  return client;
};

// The page asks for this file each time, and has the others.
beforeEach(() => vi.stubGlobal('fetch', async (address: string) => (address === '/data/meta.json' ? Response.json(META) : new Response('gone', { status: 404 }))));
afterEach(() => vi.unstubAllGlobals());

describe('createFarmsQuery', () => {
  it('takes the values that came with the prices, and puts the best mob first', async () => {
    const farms = await createClient().query(createFarmsQuery(HOUSE.key, CHOICE));

    expect(farms.map(({ mob, value }) => [mob.id, value.total])).toEqual([[1, 9_000_000], [2, 500_000]]);
    expect(farms[0]?.spike).toEqual({ itemId: 1, amount: 4 });
  });

  it('works values out again when the prices were made with other loot tables', async () => {
    const [first, second] = await createClient({ lootHash: 'loot-0' }).query(createFarmsQuery(HOUSE.key, CHOICE));

    expect([first?.mob.id, second?.mob.id]).toEqual([2, 1]);
    expect(second?.value.total).toBe(50 * 1000 + 90_000 + 100 * 50);
    expect(second?.spike).toBeNull();
  });

  it('counts only likely drops of every loot table with a minimum chance', async () => {
    const client = createClient();
    client.setQueryData(createPoolsQuery(0).queryKey, new Map([[1, createLootPool({ drops: [COMMON, SCARCE] })]]));
    const farms = await client.query(createFarmsQuery(HOUSE.key, { ...CHOICE, minimumChance: 5 }));

    expect(farms.find(({ mob }) => mob.id === 1)?.value.total).toBe(50 * 1000 + 100 * 50);
  });
});

describe('createMarketQuery', () => {
  it('loads the first auction house when the wanted one is gone', async () => {
    const { house, book } = await createClient().query(createMarketQuery('us-125'));

    expect(house).toEqual(HOUSE);
    expect(book.listings.get(1)).toEqual(createListing());
  });
});
