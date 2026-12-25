import { describe, expect, it } from 'vitest';
import { createDungeon, createDungeonFarm, createDungeonMap, createMob, createMobFarm, createPoint } from '../../../../tst/samples.ts';
import type { DungeonContext } from '../../../domain/dungeon.ts';
import type { DungeonSpot } from '../../../schema/dungeon-map.ts';
import { listEntries } from './entries.ts';
import { createRoute } from './route.ts';

const NAMES: Readonly<Record<number, string>> = { 1: 'Ghoul', 2: 'Skeleton', 3: 'Zombie', 9: 'The Baron' };
const BARON = 9;
const findName = (mobId: number): string => NAMES[mobId] ?? '';
const farmOf = (id: number, total: number) => [id, createMobFarm({ mob: createMob({ id }), health: 2400, value: { total, fromAuctions: 0, topDrops: [] } })] as const;

const createContext = (isBossRun: boolean): DungeonContext => ({
  catalog: { dungeons: {}, bossRuns: {}, loot: {}, recordedTimes: [], reals: null },
  settings: { groupDamagePerSecond: 1200, isBossRun, opensChests: true, gathersHerbs: false, gathersOre: false, countsReals: false, includesSkinning: false, minimumChance: 0 },
  book: { items: new Map(), listings: new Map() },
  // A hundred kills are worth this much.
  farms: new Map([farmOf(1, 100_000), farmOf(2, 200_000), farmOf(BARON, 5_000_000)]),
  pools: null,
});
const createSpot = (east: number, ...mobIds: readonly number[]): DungeonSpot =>
  ({ point: createPoint(east), mobs: mobIds.map((mobId) => ({ mobId, count: 1 / mobIds.length })) });

const farm = createDungeonFarm({
  dungeon: createDungeon({ bossIds: [BARON], mobs: [{ mobId: 1, count: 3 }, { mobId: 2, count: 1 }, { mobId: BARON, count: 1 }] }),
  time: { fighting: 0, walking: 100, looting: 0, drinking: 0, opening: 6 },
  secondsPerRun: 200,
  copperPerRun: 60_000,
});
const map = createDungeonMap({
  way: [createPoint(0), createPoint(10), createPoint(20)],
  walkedYards: [0, 70, 140],
  pulls: [
    { at: 1, bossId: null, spots: [createSpot(9, 1), createSpot(10, 1), createSpot(11, 1, 2, 3)] },
    { at: 2, bossId: BARON, spots: [createSpot(20, BARON), createSpot(21, 2)] },
  ],
  quests: [
    { at: 2, point: createPoint(20, 1), target: 'The Baron', quests: ['The Last Ride'] },
    { at: 1, point: createPoint(10, 30), target: 'Old Chest', quests: ['Lost', 'Found'] },
  ],
  skipped: [{ distance: 40, spots: [createSpot(50, 1, 2)] }],
});

describe('a route', () => {
  const route = createRoute(map, farm, createContext(true), findName);

  it('says who is in each pull, and what the pull earns', () => {
    expect(route.pulls).toMatchObject([
      { bossName: null, text: '2 Ghoul, Ghoul, Skeleton or other', quests: '' },
      { bossName: 'The Baron', text: 'Skeleton', quests: 'The Last Ride' },
    ]);
    expect(route.pulls[1]?.copper).toBeCloseTo(52_000);
    expect(route.pulls[1]?.dots.map(({ isBoss }) => isBoss)).toEqual([true, false]);
  });

  it('keeps the quests away from the bosses as stops', () => {
    expect(route.stops).toEqual([{ at: 1, point: createPoint(10, 30), name: 'Old Chest', quests: 'Lost, Found' }]);
  });

  it('has one part unless the map has more, and walks at the pace of the dungeon', () => {
    expect(route.partStarts).toEqual([0]);
    expect(route.walkSeconds).toEqual([0, 10, 20]);
    expect(route.skipped).toMatchObject([{ text: 'Ghoul or Skeleton' }]);
  });
});

describe('the list beside the map', () => {
  it('has the pulls and the quests in order, and then what else the run earns', () => {
    const context = createContext(true);
    const entries = listEntries(createRoute(map, farm, context, findName), farm, context, findName);

    expect(entries.map(({ kind }) => kind)).toEqual(['stop', 'pull', 'pull', 'rest']);
    expect(entries.at(-1)).toMatchObject({ text: 'Chests and crates' });
  });

  it('says when some mobs have no known place', () => {
    const context = createContext(true);
    const route = createRoute({ ...map, unplaced: [{ mobId: 3, count: 1 }] }, farm, context, findName);

    expect(listEntries(route, farm, context, findName).at(-1)).toMatchObject({ kind: 'rest', text: 'Chests, crates and mobs with no known spot' });
  });

  it('has every mob on a full clear, the bosses first', () => {
    const context = createContext(false);
    const entries = listEntries(createRoute(map, farm, context, findName), farm, context, findName);

    expect(entries).toMatchObject([
      { kind: 'mob', title: 'The Baron', text: '' },
      { kind: 'mob', title: null, text: '3 Ghoul' },
      { kind: 'mob', title: null, text: 'Skeleton' },
      { kind: 'rest', text: 'Chests and crates', copper: 5000, seconds: 6 },
    ]);
  });
});
