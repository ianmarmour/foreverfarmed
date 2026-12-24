import { describe, expect, it } from 'vitest';
import { createDrop, createDungeon, createItem, createListing, createMob } from '../../tst/samples.ts';
import type { LootableObject } from '../schema/dungeon.ts';
import { type DungeonCatalog, type DungeonContext, type DungeonSettings, calculateDungeons, calculateKill } from './dungeon.ts';
import { calculateFarm } from './farm.ts';

const GUARD = 1;
const WARDEN = 2;
const CLOTH = 10;
const SWORD = 20;

const chest: LootableObject = { objectId: 5, name: 'Chest', kind: 'chest', skill: 0, count: 2, loot: [{ itemId: CLOTH, units: 3 }] };
const vein: LootableObject = { objectId: 6, name: 'Vein', kind: 'ore', skill: 100, count: 1, loot: [{ itemId: CLOTH, units: 1 }] };
const settings: DungeonSettings = {
  groupDamagePerSecond: 1200,
  isBossRun: true,
  opensChests: true,
  gathersHerbs: false,
  gathersOre: false,
  countsReals: false,
  includesSkinning: false,
  minimumChance: 0,
};
const catalog: DungeonCatalog = {
  dungeons: {
    Keep: createDungeon({ mobs: [{ mobId: GUARD, count: 30 }, { mobId: WARDEN, count: 1 }], bossIds: [WARDEN], realBossIds: [WARDEN], walkYards: 1000, objects: [chest, vein] }),
    Crypt: createDungeon({ mobs: [{ mobId: GUARD, count: 9 }], packCount: 3 }),
    Ruin: createDungeon(),
  },
  bossRuns: { Keep: { mobs: [{ mobId: GUARD, count: 12 }, { mobId: WARDEN, count: 1 }], objectCounts: [1, 0], walkYards: 700, map: 'keep' } },
  loot: {
    Keep: {
      boss: [{ itemId: SWORD, unitsPerFullClear: 1, unitsPerBossRun: 1 }],
      trash: [{ itemId: CLOTH, unitsPerFullClear: 30, unitsPerBossRun: 12 }],
      skins: { boss: [], trash: [{ itemId: CLOTH, unitsPerFullClear: 5, unitsPerBossRun: 2 }] },
    },
  },
  recordedTimes: [],
  reals: { crate: 7, cost: 5, opened: 100, items: [{ itemId: CLOTH, units: 10 }] },
};

const mobs = [
  createMob({ id: GUARD, placeKind: 'dungeon', health: 2400, coin: 10, topDrops: [createDrop({ itemId: CLOTH, chance: 40, units: 1 })] }),
  createMob({ id: WARDEN, placeKind: 'dungeon', rank: 'boss', health: 12_000, coin: 100, topDrops: [createDrop({ itemId: CLOTH, chance: 90, units: 1 }), createDrop({ itemId: SWORD, chance: 20, units: 1 })] }),
];
const farms = new Map(mobs.map((mob) => [mob.id, calculateFarm(mob, {
  settings: { damagePerSecond: 350, health: 5000, travelSpeed: 7, layerSwaps: 0 },
  typical: { findHealth: () => 1000, spawnGap: 30 },
  pulls: { fighters: new Map(), pulls: new Map() },
  killValues: new Map([[GUARD, { total: 11_000, fromAuctions: 0, topDrops: [] }], [WARDEN, { total: 510_000, fromAuctions: 0, topDrops: [] }]]),
})]));

const createContext = (changes: Partial<DungeonSettings> = {}, known: Partial<DungeonCatalog> = {}): DungeonContext => ({
  catalog: { ...catalog, ...known },
  settings: { ...settings, ...changes },
  book: {
    items: new Map([[CLOTH, createItem({ quality: 'common', vendorPrice: 100 })], [SWORD, createItem({ quality: 'rare', vendorPrice: 5000 })]]),
    listings: new Map([[SWORD, createListing({ itemId: SWORD, price: null })]]),
  },
  farms,
  pools: new Map(mobs.map((mob) => [mob.id, { drops: mob.topDrops, skins: [], spawnPoints: new Map() }])),
});
const runKeep = (changes?: Partial<DungeonSettings>, known?: Partial<DungeonCatalog>) => {
  const [keep] = calculateDungeons(createContext(changes, known));
  if (!keep) throw new Error('The Keep has mobs, so it should have a run.');
  return keep;
};

describe('calculateDungeons', () => {
  it('leaves out a dungeon with nothing to kill', () => {
    expect(calculateDungeons(createContext()).map(({ name }) => name)).toEqual(['Keep', 'Crypt']);
  });

  it('splits the gold of a boss run by where it comes from', () => {
    const { gold, copperPerRun, killCount } = runKeep();

    expect(killCount).toBe(13);
    expect(gold).toEqual({ bosses: 5000, trash: 12 * 100, coin: 12 * 10 + 100, chests: 300, groundLoot: 0, gathering: 0, reals: 0 });
    expect(copperPerRun).toBe(5000 + 1200 + 220 + 300);
  });

  it('gives each of five players a fifth of what an hour of runs earns', () => {
    const { copperPerHour, runsPerHour, copperPerRun } = runKeep();

    expect(copperPerHour).toBeCloseTo((runsPerHour * copperPerRun) / 5);
  });

  it('kills everything on a full clear', () => {
    const { killCount, drops, objects } = runKeep({ isBossRun: false, gathersOre: true });

    expect(killCount).toBe(31);
    expect(drops.trash.get(CLOTH)).toBe(30);
    expect(objects.map(({ name, count }) => [name, count])).toEqual([['Chest', 2], ['Vein', 1]]);
  });
});

describe('the time of a run', () => {
  it('adds up fighting, walking, looting, drinking, and opening', () => {
    expect(runKeep().time).toEqual({ fighting: 34, walking: 100, looting: 13 + 2, drinking: 8.5, opening: 3 });
  });

  it('never runs more than five instances an hour', () => {
    expect(runKeep({ groupDamagePerSecond: 100_000 }).runsPerHour).toBe(5);
  });

  it('stretches the time to what groups on record take', () => {
    const recorded = { recordedTimes: [{ minutes: 20, runs: 40, dungeons: ['Keep'] }] };
    const { secondsPerRun, pace } = runKeep({}, recorded);
    const crypt = calculateDungeons(createContext({}, recorded))[1];

    expect(secondsPerRun).toBeCloseTo(1200);
    expect(pace.recordedRuns).toBe(40);
    expect(crypt?.pace).toEqual({ factor: pace.factor, recordedRuns: 0 });
  });
});

describe('what a run gives', () => {
  it('gives every player the value of a Real on the first run of the day', () => {
    expect(runKeep({ countsReals: true }).gold.reals).toBe((1000 / 5) * 5);
  });

  it('names the drop of a boss that earns the most', () => {
    expect(runKeep().bosses).toEqual([{ mobId: WARDEN, count: 1, copperPerKill: 5100, bestDrop: { itemId: SWORD, chance: 20 } }]);
  });

  it('counts skins only when somebody skins', () => {
    expect(runKeep({ includesSkinning: true }).drops.trash.get(CLOTH)).toBe(14);
  });

  it('leaves out unlikely drops with a minimum chance', () => {
    const { drops } = runKeep({ minimumChance: 30 });

    expect([...drops.boss.keys()]).toEqual([CLOTH]);
    expect(drops.trash.get(CLOTH)).toBe(12);
  });
});

describe('calculateKill', () => {
  it('shares the rolls of the bosses between them', () => {
    expect(calculateKill(runKeep(), WARDEN, createContext())).toEqual({ seconds: 10 + 2.5 + 1 + 2, copper: 5100 });
    expect(calculateKill(runKeep(), GUARD, createContext())).toEqual({ seconds: 2 + 0.5 + 1, copper: 110 });
  });
});
