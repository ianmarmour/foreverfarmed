// Plain examples of the data, for unit tests to change one thing at a time.
import type { DungeonFarm } from '../src/domain/dungeon.ts';
import type { GatherLoop, LoopHour } from '../src/domain/loop.ts';
import type { DungeonMap, DungeonPoint } from '../src/schema/dungeon-map.ts';
import type { Dungeon, LootableObject } from '../src/schema/dungeon.ts';
import type { NodeType } from '../src/schema/gathering.ts';
import type { Item } from '../src/schema/item.ts';
import type { Listing } from '../src/schema/market.ts';
import type { Drop, LootPool, Mob } from '../src/schema/mob.ts';
import type { Route, RoutePull } from '../src/web/dungeons/route/route.ts';
import type { LoopRouteOptions } from '../src/web/gathering/map/route.ts';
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
  isSummoned: false,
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
  company: { seconds: 0, copper: 0, spawnCount: 10, skippedCount: 0 },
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

const createPoint = (east: number, south = 0, height = 0): DungeonPoint => ({ east, south, height });

const createDungeonMap = (changes: Partial<DungeonMap> = {}): DungeonMap => ({
  size: [100, 100],
  way: [],
  walkedYards: [],
  pulls: [],
  quests: [],
  skipped: [],
  unplaced: [],
  partStarts: [],
  run: { mobs: [], objectCounts: [], walkYards: null, map: null },
  ...changes,
});

const createRoutePull = (changes: Partial<RoutePull> = {}): RoutePull =>
  ({ at: 0, bossName: null, dots: [], text: '', quests: '', seconds: 10, copper: 100, ...changes });

/** A straight way of 100 yards to the east, with a point each 10 yards, walked at 1 yard a second. */
const createStraightRoute = (changes: Partial<Route> = {}): Route => ({
  isFullClear: false,
  size: [100, 100],
  way: Array.from({ length: 11 }, (_, index) => createPoint(index * 10)),
  walkSeconds: Array.from({ length: 11 }, (_, index) => index * 10),
  pace: 1,
  partStarts: [0],
  pulls: [],
  stops: [],
  skipped: [],
  hasUnplacedMobs: false,
  ...changes,
});

const createNodeType = (changes: Partial<NodeType> = {}): NodeType => ({
  name: 'Peacebloom',
  profession: 'herbalism',
  skill: 1,
  yields: [{ itemId: 7, chance: 100, units: 4, amounts: null }],
  respawnSeconds: 300,
  gathers: 1,
  ...changes,
});

const createLoopHour = (changes: Partial<LoopHour> = {}): LoopHour => ({
  loop: { rideSeconds: 240, sitesInSight: 54, skill: 250, mobHealth: 0, pools: [{ nodeId: 9, nodesUp: 5, shareInSight: 0.8, mobHealth: 0, detourSeconds: 5 }] },
  layerSwaps: 0,
  lapSeconds: 360,
  rideSeconds: 240,
  nodesPerLap: 9.6,
  mobHealthPerLap: 0,
  unitsPerHour: new Map(),
  nodesPerHour: new Map(),
  ...changes,
});

const createGatherLoop = (changes: Partial<GatherLoop> = {}): GatherLoop =>
  ({ zoneId: 4, name: 'Blasted Lands', loopIndex: 0, hour: createLoopHour(), copperPerHour: 630_000, items: [], ...changes });

/** A loop in a zone of 10,000 by 10,000 yards: 1,000 yards to the east and back, with a stop at each end. */
const createLoopRouteOptions = (changes: Partial<LoopRouteOptions> = {}): LoopRouteOptions => ({
  path: {
    sitesInSight: [0],
    stops: [
      { site: 0, gatherSeconds: 10, rideSeconds: 20, line: [1000, 2000, 2000, 2000] },
      { site: 1, gatherSeconds: 10, rideSeconds: 20, line: [2000, 2000, 1000, 2000] },
    ],
  },
  zone: {
    mapId: 1,
    box: [0, 0, 10_000, 10_000],
    sites: [{ x: 10, y: 20, nodeIds: [1], height: null }, { x: 30, y: 20, nodeIds: [1, 2], height: null }],
    shareUp: new Map(),
    pools: null,
  },
  types: new Map([[1, createNodeType()]]),
  profession: 'herbalism',
  findItemName: (itemId) => `Item ${itemId}`,
  ...changes,
});

export {
  createDrop,
  createDungeon,
  createDungeonFarm,
  createDungeonMap,
  createGatherLoop,
  createItem,
  createListing,
  createLootPool,
  createLootableObject,
  createLoopHour,
  createLoopRouteOptions,
  createMob,
  createMobFarm,
  createNodeType,
  createPoint,
  createRoutePull,
  createStraightRoute,
};
