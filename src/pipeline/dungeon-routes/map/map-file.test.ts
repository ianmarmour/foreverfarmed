import { describe, expect, it } from 'vitest';
import { createDungeon, createLootableObject } from '../../../../tst/samples.ts';
import type { DungeonMap } from '../../../schema/dungeon-map.ts';
import { createArea, createFloor, createPlan, createSpawn } from '../../testing/dungeon.ts';
import type { DungeonDescription } from '../description.ts';
import { createDungeonMap, mapRoute } from './map-file.ts';
import type { RoutePlan } from '../plan.ts';
import { reportRoute } from '../report.ts';
import { findRoute } from '../route/route.ts';
import { useTestPipeline } from '../../testing/server.ts';

const context = useTestPipeline();
const [BOSS, GUARD, GUEST, SUMMONED] = [1, 2, 3, 4];
const [CHEST, FAR_CHEST] = [50, 60];
const FLOOR = createFloor(createArea(-5, -8, 60, 8));
const SIDE_ROOM = createFloor(createArea(30, 8, 40, 160));

const plan: RoutePlan = createPlan(
  { [BOSS]: { role: 'goal' }, [GUARD]: {}, [GUEST]: { level: 1 } },
  {
    spawns: [createSpawn(BOSS, 50, 0), createSpawn(GUARD, 50, 0, { count: 0.5 }), createSpawn(GUARD, 35, 100), createSpawn(GUARD, 0, 90)],
    scripted: [createSpawn(GUEST, 20, 0)],
    questPlaces: [[{ x: 35, y: 12, z: 0 }]],
  },
);
const description: DungeonDescription = {
  name: 'Deadmines',
  mapId: 36,
  plan,
  dungeon: createDungeon({ bossIds: [BOSS, SUMMONED], mobs: [{ mobId: BOSS, count: 1 }, { mobId: GUARD, count: 3 }], objects: [CHEST, FAR_CHEST].map((objectId) => createLootableObject({ objectId })) }),
  questPlaces: [{ target: 'Altar', quests: ['Prayer'], places: [{ x: 35, y: 12, z: 0 }] }],
  unplaced: [createSpawn(SUMMONED, 0, 0, { count: 0.3 })],
  objects: [{ objectId: CHEST, x: 45, y: 4, z: 0, count: 0.5 }, { objectId: FAR_CHEST, x: 35, y: 150, z: 0, count: 1 }],
  shares: { standing: new Map([[GUARD, 3]]), bossCorpses: 100, findShare: () => 0.4 },
  orderedIds: new Set([BOSS]),
};
const mapped = mapRoute(findRoute(plan, new Map(), [FLOOR, SIDE_ROOM]));
const map: DungeonMap = createDungeonMap(description, mapped, 'deadmines');

describe('createDungeonMap', () => {
  it('draws the way from the corner of the map', () => {
    expect(map.size[0]).toBeGreaterThan(100 + 34);
    expect(map.way).toHaveLength(map.walkedYards.length);
    expect([map.walkedYards[0], map.walkedYards.at(-1)]).toEqual([0, map.run.walkYards]);
    const [start, end] = [map.way[0], map.way.at(-1)];
    expect((start?.south ?? 0) - (end?.south ?? 0)).toBeCloseTo(50, 0);
  });

  it('lists the pulls, the quests, and what is left alone', () => {
    expect(map.pulls.map(({ bossId, spots }) => [bossId, spots.map(({ mobs }) => mobs)])).toEqual([
      [null, [[{ mobId: GUEST, count: 1 }]]],
      [BOSS, [[{ mobId: BOSS, count: 1 }, { mobId: GUARD, count: 0.5 }]]],
    ]);
    expect(map.quests).toMatchObject([{ target: 'Altar', quests: ['Prayer'] }]);
    expect(map.skipped.map(({ distance }) => Math.round(distance / 10))).toEqual([9]);
    expect(map.partStarts).toEqual([]);
  });

  it('counts what the run kills and passes', () => {
    expect(map.unplaced).toEqual([{ mobId: SUMMONED, count: 0.3 }, { mobId: GUARD, count: 0.4 }]);
    expect(map.run.mobs).toEqual([{ mobId: GUEST, count: 1 }, { mobId: BOSS, count: 1 }, { mobId: GUARD, count: 0.9 }, { mobId: SUMMONED, count: 0.3 }]);
    expect(map.run).toMatchObject({ objectCounts: [0.5, 0], map: 'deadmines' });
  });
});

describe('reportRoute', () => {
  it('compares the run with what groups kill', () => {
    reportRoute({ description, mapped, map, images: { squareCount: 900, pieceCount: 2 }, seconds: 3 }, (mobId) => `Mob ${mobId}`, context);
    expect(context.messages[0]).toMatch(/^Deadmines: 2 pulls and 1 packs left alone, \d+ yards, in 3 s$/);
    expect(context.messages.slice(1)).toEqual([
      '   2 of 3 other mobs, where groups are recorded to kill 1',
      '   900 square yards of floor, 2 pictures',
      '   Mob 1',
      '   quests: Altar',
      '   nowhere on the map: Mob 4 0.3, Mob 2 0.4',
    ]);
  });
});
