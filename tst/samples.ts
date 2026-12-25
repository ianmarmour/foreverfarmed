// Plain examples of the data, for unit tests to change one thing at a time.
import type { DungeonFarm } from '../src/domain/dungeon.ts';
import type { Dungeon, LootableObject } from '../src/schema/dungeon.ts';
import type { Item } from '../src/schema/item.ts';
import type { Listing } from '../src/schema/market.ts';
import type { Drop, LootPool, Mob } from '../src/schema/mob.ts';
import type { MobFarm } from '../src/web/mobs/farms.ts';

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

const createMobFarm = ({ mob = createMob(), ...changes }: Partial<MobFarm> = {}): MobFarm => ({
  mob,
  value: { total: 20_000, fromAuctions: 15_000, topDrops: [] },
  health: 3500,
  secondsPerKill: 20,
  killLimit: 500,
  killsPerHour: 180,
  copperPerHour: 36_000,
  company: { seconds: 0, copper: 0, spawnCount: 10, skippedCount: 0, worstDamage: 0 },
  spike: null,
  slowSeller: null,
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

const createDungeonFarm = ({ dungeon = createDungeon(), ...changes }: Partial<DungeonFarm> = {}): DungeonFarm => ({
  name: 'The Stockade',
  dungeon,
  mobs: dungeon.mobs,
  killCount: 61,
  groupSize: 5,
  time: { fighting: 400, walking: 300, looting: 200, drinking: 100, opening: 0 },
  pace: { factor: 1, recordedRuns: 0 },
  secondsPerRun: 1000,
  runsPerHour: 3.6,
  gold: { bosses: 0, trash: 0, coin: 0, chests: 0, groundLoot: 0, gathering: 0, reals: 0 },
  copperPerRun: 50_000,
  copperPerHour: 36_000,
  bosses: [],
  objects: [],
  drops: { boss: new Map(), trash: new Map() },
  topItems: [],
  ...changes,
});

export {
  createDrop,
  createDungeon,
  createDungeonFarm,
  createItem,
  createListing,
  createLootPool,
  createLootableObject,
  createMob,
  createMobFarm,
};
