// Plain examples of the data, for unit tests to change one thing at a time.
import type { Dungeon, LootableObject } from '../src/schema/dungeon.ts';
import type { Item } from '../src/schema/item.ts';
import type { Listing } from '../src/schema/market.ts';
import type { Drop, LootPool, Mob } from '../src/schema/mob.ts';

const createItem = (changes: Partial<Item> = {}): Item => ({
  name: 'Runecloth',
  quality: 'uncommon',
  category: 'cloth',
  icon: null,
  vendorPrice: 100,
  origin: [],
  sourceCount: 0,
  requiredLevel: 0,
  bindsOnPickup: false,
  isQuestItem: false,
  isNew: false,
  isCrafted: false,
  ...changes,
});

const createListing = (changes: Partial<Listing> = {}): Listing => ({
  itemId: 1,
  price: 1000,
  lowestPrice: 900,
  unitsListed: 50,
  change: null,
  unitsSoldPerDay: 100,
  tradedPerDay: 100_000,
  priceHistory: [],
  listedHistory: [],
  lastSeen: null,
  ...changes,
});

const createDrop = (changes: Partial<Drop> = {}): Drop => ({
  itemId: 1,
  chance: 50,
  units: 0.5,
  isQuestOnly: false,
  isRateUnknown: false,
  isSkinningMeasured: false,
  isMeasured: true,
  isUnseen: false,
  isRough: false,
  ...changes,
});

const createMob = (changes: Partial<Mob> = {}): Mob => ({
  id: 7441,
  name: 'Winterfall Totemic',
  levels: { low: 54, high: 55 },
  rank: 'normal',
  place: 'Winterspring',
  placeKind: 'world',
  spawnCount: 10,
  spawnsUp: 10,
  respawnSeconds: 300,
  spawnGap: 14,
  health: 3500,
  damagePerSecond: 100,
  coin: 50,
  corpsesSeen: 200,
  topDrops: [],
  dropCount: 0,
  isFactionNpc: false,
  isEventOnly: false,
  isNew: false,
  isSkinnable: false,
  isCoinMeasured: true,
  isSkullLevel: false,
  isEstimated: false,
  ...changes,
});

const createLootPool = (changes: Partial<LootPool> = {}): LootPool => ({ drops: [], skins: [], spawnPoints: new Map(), ...changes });

const createLootableObject = (changes: Partial<LootableObject> = {}): LootableObject => ({ objectId: 1, name: 'Battered Chest', kind: 'chest', skill: 0, count: 1, loot: [], ...changes });

const createDungeon = (changes: Partial<Dungeon> = {}): Dungeon => ({
  levels: { low: 23, high: 26 },
  mobs: [],
  bossIds: [],
  objects: [],
  packCount: null,
  walkYards: null,
  groupSize: null,
  realBossIds: [],
  isCountedFromKills: false,
  ...changes,
});

export { createDrop, createDungeon, createItem, createListing, createLootPool, createLootableObject, createMob };
