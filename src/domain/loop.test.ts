import { describe, expect, it } from 'vitest';
import { createItem } from '../../tst/samples.ts';
import type { LoopIndex, LoopSummary } from '../schema/loop.ts';
import { type GatherSettings, type Patch, calculateLapPace, findBestLoops, findCombinations } from './loop.ts';

const HOUR = 3600;
const HERB = 1;
const ROSECAP = 249_424;
const DEATH_LOTUS = 248_822;
const HYJAL = 616;

const loop: LoopSummary = {
  rideSeconds: 300,
  sitesInSight: 40,
  skill: 300,
  mobHealth: 0,
  pools: [{ nodeId: 9, nodesUp: 5, shareInSight: 0.8, mobHealth: 0, detourSeconds: 5 }],
};
const index: LoopIndex = {
  built: 0,
  sight: 100,
  layerSwaps: [0, 10],
  speeds: [7, 14],
  falls: ['None', 'Half Health'],
  skills: [150, 300],
  damagePerSecond: 350,
  types: new Map([[9, {
    yields: [{ itemId: HERB, chance: 100, units: 4, amounts: null }, { itemId: ROSECAP, chance: 2, units: 0.02, amounts: null }],
    respawnSeconds: 300,
    gathers: 1,
  }]]),
  zones: new Map([[HYJAL, { name: 'Mount Hyjal', combos: Array.from({ length: 16 }, (_, combination) => (combination % 2 === 1 ? 0 : -1)), loops: [loop] }]]),
};
const settings: GatherSettings = { profession: 'herbalism', skill: 300, speed: 14, fall: 1, gloves: 'none', bountifulHarvest: 0, damagePerSecond: 350, layerSwaps: 0 };
const book = { items: new Map([[HERB, createItem()], [ROSECAP, createItem()], [DEATH_LOTUS, createItem()]]), listings: new Map() };

const findUnits = (changes: Partial<GatherSettings>, itemId: number): number =>
  findBestLoops(index, book, { ...settings, ...changes })[0]?.items.find((item) => item.itemId === itemId)?.unitsPerHour ?? 0;

describe('calculateLapPace', () => {
  const patch: Patch = { nodesUp: 5, shareInSight: 0.8, respawnSeconds: 600, secondsPerNode: 10 };

  it('is the ride alone when there is nothing to pick', () => {
    expect(calculateLapPace(300, [], 0)).toEqual({ lapSeconds: 300, nodesPerHour: [] });
  });

  it('makes a lap longer by its stops', () => {
    const { lapSeconds, nodesPerHour: [nodes = 0] } = calculateLapPace(300, [patch], 0);

    expect(lapSeconds).toBeCloseTo(300 + ((nodes * lapSeconds) / HOUR) * patch.secondsPerNode, 0);
  });

  it('finds a node that never comes back once on each layer', () => {
    const once = { nodesUp: 1, shareInSight: 1, respawnSeconds: HOUR * 10, secondsPerNode: 0 };

    expect(calculateLapPace(60, [once], 0).nodesPerHour[0]).toBeCloseTo(1);
    expect(calculateLapPace(60, [once], 3).nodesPerHour[0]).toBeCloseTo(4);
  });

  it('never finds more in a lap than the pool keeps up in sight', () => {
    const { lapSeconds, nodesPerHour: [nodes = 0] } = calculateLapPace(300, [patch], 0);

    expect((nodes * lapSeconds) / HOUR).toBeLessThanOrEqual(patch.nodesUp * patch.shareInSight + 0.01);
  });

  it('finds nothing out of sight', () => {
    expect(calculateLapPace(300, [{ ...patch, shareInSight: 0 }], 0).nodesPerHour).toEqual([0]);
  });
});

describe('findCombinations', () => {
  it('takes the highest skill that the character has, without and with layer swaps', () => {
    expect(findCombinations(index, settings)).toEqual([7, 15]);
    expect(findCombinations(index, { ...settings, skill: 299 })).toEqual([6, 14]);
  });

  it('counts the skill of gloves', () => {
    expect(findCombinations(index, { ...settings, skill: 295, gloves: 'skill5' })).toEqual([7, 15]);
  });

  it('is empty under the lowest skill', () => {
    expect(findCombinations(index, { ...settings, skill: 100 })).toEqual([]);
  });
});

describe('findBestLoops', () => {
  it('prices what an hour finds', () => {
    const [best] = findBestLoops(index, book, settings);
    const herb = best?.items[0];

    expect(best).toMatchObject({ zoneId: HYJAL, name: 'Mount Hyjal', loopIndex: 0 });
    expect(herb?.itemId).toBe(HERB);
    expect(herb?.unitsPerHour).toBeCloseTo((best?.hour.nodesPerHour.get(HERB) ?? 0) * 4);
    expect(herb?.copperPerHour).toBeCloseTo((herb?.unitsPerHour ?? 0) * 100);
  });

  it('leaves out a zone without a loop for the settings', () => {
    expect(findBestLoops(index, book, { ...settings, skill: 200 })).toEqual([]);
  });

  it('finds more with layer swaps', () => {
    expect(findUnits({ layerSwaps: 10 }, HERB)).toBeGreaterThan(findUnits({}, HERB));
  });

  it('finds scarce materials more often with Bountiful Harvest', () => {
    expect(findUnits({ bountifulHarvest: 2 }, ROSECAP)).toBeCloseTo(findUnits({}, ROSECAP) * 1.4);
    expect(findUnits({ bountifulHarvest: 2 }, HERB)).toBeCloseTo(findUnits({}, HERB));
  });

  it('finds Death Lotus in Mount Hyjal with Lotus Claw only', () => {
    expect(findUnits({ gloves: 'lotus' }, DEATH_LOTUS)).toBeGreaterThan(0);
    expect(findUnits({}, DEATH_LOTUS)).toBe(0);
  });

  it('takes longer with less damage when mobs are in the way', () => {
    const guarded = { ...index, zones: new Map([[HYJAL, { name: 'Mount Hyjal', combos: Array.from({ length: 16 }, () => 0), loops: [{ ...loop, mobHealth: 35_000 }] }]]) };
    const [strong] = findBestLoops(guarded, book, { ...settings, damagePerSecond: 350 });
    const [weak] = findBestLoops(guarded, book, { ...settings, damagePerSecond: 175 });

    expect(strong?.hour.rideSeconds).toBe(300);
    expect(weak?.hour.rideSeconds).toBeCloseTo(400);
  });
});
