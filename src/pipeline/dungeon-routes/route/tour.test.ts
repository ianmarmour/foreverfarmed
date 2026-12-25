import { describe, expect, it } from 'vitest';
import { createPlan, createSpawn } from '../../testing/dungeon.ts';
import type { Leg, LegTable } from './legs.ts';
import type { Pack } from '../packs/packs.ts';
import type { PlannedMob } from '../plan.ts';
import type { Spot, Stop, Stops } from './stops.ts';
import { type TourContext, type TourPlan, planTour } from './tour.ts';

/** Every floor of this dungeon is on one line. Its number is the seconds of the walk from the entrance. */
const DOOR = 0;
const NO_PLACE = { x: 0, y: 0, z: 0 };

const createSpot = (floor: number, pack: number | null = null): Spot => ({ floor, pack, place: NO_PLACE });
const createStop = (changes: Partial<Stop>): Stop => ({ bossId: null, quest: null, gate: null, gatedBossId: null, order: null, spots: [], ...changes });
const createBoss = (bossId: number, order: number | null, ...spots: readonly Spot[]): Stop => createStop({ bossId, order, spots });

const createLegs = (floors: readonly number[], findPacks: (from: number, to: number) => readonly number[]): LegTable => {
  const createLeg = (from: number, to: number): Leg => ({ walkSeconds: Math.abs(to - from), packs: findPacks(from, to), patches: [] });
  return { legs: new Map(floors.map((from) => [from, new Map(floors.map((to) => [to, createLeg(from, to)]))])), patchCount: 0 };
};

/** Plans a tour where a fight takes 10 seconds. */
const plan = (stops: Partial<Stops>, mobs: Readonly<Record<number, Partial<PlannedMob>>>, changes: Partial<TourContext> = {}): TourPlan => {
  const all: Stops = { bosses: [], gates: [], options: [], ...stops };
  const floors = [...new Set([DOOR, ...[...all.bosses, ...all.gates, ...all.options].flatMap(({ spots }) => spots.map(({ floor }) => floor))])];
  const createPack = (): Pack => ({ mobs: [{ spawn: createSpawn(1, 0, 0), count: 1 }], bossId: null, floor: 0, isScripted: false });
  return planTour({ plan: createPlan(mobs), packs: [createPack(), createPack()], fights: [10, 10], door: DOOR, table: createLegs(floors, () => []), ...changes }, all);
};

const listFloors = ({ tour }: TourPlan): readonly number[] => tour.map(({ spot }) => spot.floor);

describe('planTour', () => {
  it('visits the bosses on the way and ends with the last one of the order', () => {
    const bosses = [createBoss(1, 1, createSpot(30)), createBoss(2, 3, createSpot(60)), createBoss(3, 2, createSpot(10))];
    expect(listFloors(plan({ bosses }, { 1: {}, 2: {}, 3: {} }))).toEqual([10, 30, 60]);
  });

  it('goes against the order only when that saves enough', () => {
    const mobs = { 1: {}, 2: {}, 3: {} };
    const createBosses = (yards: number): readonly Stop[] => [createBoss(1, 1, createSpot(yards)), createBoss(2, 2, createSpot(1)), createBoss(3, 3, createSpot(50))];
    expect(listFloors(plan({ bosses: createBosses(5) }, mobs))).toEqual([5, 1, 50]);
    expect(listFloors(plan({ bosses: createBosses(20) }, mobs))).toEqual([1, 20, 50]);
  });

  it('picks the best place of a boss that can be in several', () => {
    const bosses = [createBoss(1, null, createSpot(90), createSpot(20)), createBoss(2, 1, createSpot(40))];
    expect(listFloors(plan({ bosses }, { 1: {}, 2: {} }))).toEqual([20, 40]);
  });

  it('kills what has to die first', () => {
    const gate = { gate: 0, gatedBossId: 1 };
    const spots = [createSpot(50, 0), createSpot(70, 1)];
    const stops = { bosses: [createBoss(1, null, createSpot(10)), createBoss(2, 9, createSpot(80))], gates: [createStop({ ...gate, spots }), createStop({ ...gate, spots })] };
    const floors = listFloors(plan(stops, { 1: {}, 2: {} }));
    expect([floors.slice(0, 2).toSorted(), floors.slice(2)]).toEqual([[50, 70], [10, 80]]);
    const bosses = [createBoss(1, null, createSpot(10)), createBoss(2, null, createSpot(30)), createBoss(3, 9, createSpot(50))];
    expect(listFloors(plan({ bosses }, { 1: { afterId: 2 }, 2: {}, 3: {} }))).toEqual([30, 10, 50]);
  });
});

describe('planTour with options', () => {
  const bosses = [createBoss(1, 1, createSpot(50))];

  it('takes along what is close, and skips the rest', () => {
    const options = [createStop({ quest: 0, spots: [createSpot(60)] }), createBoss(4, null, createSpot(90, 1)), createBoss(5, null, createSpot(20, 0))];
    const { tour, skippedIds } = plan({ bosses, options }, { 1: {}, 4: {}, 5: {} });
    expect(tour.map(({ spot }) => spot.floor)).toEqual([20, 60, 50]);
    expect(skippedIds).toEqual([4]);
  });

  it('counts a fight only once', () => {
    const context: Partial<TourContext> = { fights: [40, 40], table: createLegs([0, 45, 50], (_, to) => (to === 45 ? [0] : [])) };
    const createOption = (pack: number | null): readonly Stop[] => [createStop({ quest: 0, spots: [createSpot(45, pack)] })];
    expect(listFloors(plan({ bosses, options: createOption(null) }, { 1: {} }, context))).toEqual([50]);
    expect(listFloors(plan({ bosses, options: createOption(0) }, { 1: {} }, context))).toEqual([45, 50]);
  });

  it('names the bosses that no way leads to', () => {
    const { legs } = createLegs([0, 50], () => []);
    const unreachable = [...bosses, createBoss(2, null, createSpot(99))];
    expect(plan({ bosses: unreachable }, { 1: {}, 2: {} }, { table: { legs, patchCount: 0 } })).toMatchObject({ unreachedIds: [2], tour: [{ stop: { bossId: 1 } }] });
    expect(() => plan({}, {})).toThrow('There is no boss to go for.');
  });
});
