import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HouseMarket } from '../../schema/market.ts';
import { createDrop, createItem, createListing, createLootPool, createMob } from '../../../tst/samples.ts';
import * as files from '../files/data.ts';
import { type FarmChoice, type Market, calculateFarms, loadMarket } from './farms.ts';

vi.mock(import('../files/data.ts'));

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

const createMarket = async (changes?: Partial<HouseMarket>): Promise<Market> => ({ house: HOUSE, prices: createPrices(changes), book: { items: ITEMS, listings: new Map() } });

beforeEach(() => {
  vi.mocked(files.loadMobs).mockResolvedValue(MOBS);
  vi.mocked(files.loadPulls).mockResolvedValue({ fighters: new Map(), pulls: new Map() });
  vi.mocked(files.loadItems).mockResolvedValue(ITEMS);
  vi.mocked(files.loadLootVersion).mockResolvedValue({ hash: HASH, build: '1', builtAt: 0, pools: 1, forever: { kills: 0, mobs: 0, submissions: 0, recordedUntil: 0 }, sources: [] });
});
afterEach(() => vi.resetAllMocks());

describe('calculateFarms', () => {
  it('takes the values that came with the prices, and puts the best mob first', async () => {
    const farms = await calculateFarms(createMarket(), CHOICE);

    expect(farms.map(({ mob, value }) => [mob.id, value.total])).toEqual([[1, 9_000_000], [2, 500_000]]);
    expect(farms[0]?.spike).toEqual({ itemId: 1, amount: 4 });
  });

  it('works values out again when the prices were made with other loot tables', async () => {
    const [first, second] = await calculateFarms(createMarket({ lootHash: 'loot-0' }), CHOICE);

    expect([first?.mob.id, second?.mob.id]).toEqual([2, 1]);
    expect(second?.value.total).toBe(50 * 1000 + 90_000 + 100 * 50);
    expect(second?.spike).toBeNull();
  });

  it('counts only likely drops of every loot table with a minimum chance', async () => {
    vi.mocked(files.loadAllPools).mockResolvedValue(new Map([[1, createLootPool({ drops: [COMMON, SCARCE] })]]));
    const farms = await calculateFarms(createMarket(), { ...CHOICE, minimumChance: 5 });

    expect(farms.find(({ mob }) => mob.id === 1)?.value.total).toBe(50 * 1000 + 100 * 50);
  });
});

describe('loadMarket', () => {
  it('loads the first auction house when the wanted one is gone', async () => {
    vi.mocked(files.loadMeta).mockResolvedValue({ generated: 0, houses: [HOUSE], categories: [], loot: { build: '1', hash: HASH, kills: 0 } });
    vi.mocked(files.loadHousePrices).mockImplementation(async (key) => {
      if (key !== HOUSE.key) throw new Error('gone');
      return createPrices();
    });
    const { house, book } = await loadMarket('us-125');

    expect(house).toEqual(HOUSE);
    expect(book.listings.get(1)).toEqual(createListing());
  });
});
