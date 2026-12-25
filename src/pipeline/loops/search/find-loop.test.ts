import { describe, expect, it } from 'vitest';
import { findLoop } from './find-loop.ts';
import { HERB, LOTUS, SETTINGS, type SketchedSite, VEIN, createFacts, createRing } from '../samples.ts';

const search = (sites: readonly SketchedSite[], settings: Partial<typeof SETTINGS> = {}, tours: readonly (readonly number[])[] = []) =>
  findLoop(createFacts(sites), { ...SETTINGS, ...settings }, { tours, memory: new Map() });

describe('findLoop', () => {
  it('rides around a ring of herbs once', () => {
    const found = search(createRing(24, 30));
    expect(found?.path.sitesInSight).toHaveLength(24);
    expect(found?.summary.rideSeconds).toBeLessThan((2 * Math.PI * 300) / SETTINGS.speed);
    expect(found?.summary).toMatchObject({ sitesInSight: 24, skill: 150, mobHealth: 0, pools: [{ nodeId: HERB, nodesUp: 12, shareInSight: 1, mobHealth: 0 }] });
  });

  it('rides to a site far away only when there is time for it', () => {
    const [slow, quick] = [0, 100].map((layerSwaps) => search([...createRing(12, 9), [50, 95, HERB]], { layerSwaps })?.path.sitesInSight);
    expect([slow?.includes(12), quick?.includes(12)]).toEqual([true, false]);
  });

  it('draws a closed line from stop to stop', () => {
    const { path, tour } = search(createRing(8, 25)) ?? {};
    const stops = path?.stops ?? [];
    expect(stops.map(({ site }) => site)).toEqual(tour);
    expect(stops.map(({ line }) => line.slice(-2))).toEqual([...stops.slice(1), ...stops.slice(0, 1)].map(({ line }) => line.slice(0, 2)));
  });

  it('finds nothing without skill, value, or a second site', () => {
    expect([search(createRing(5, 9), { skill: 1 }), search([[50, 50, HERB]]), search([[50, 50, VEIN], [60, 50, VEIN]])]).toEqual([null, null, null]);
    expect(findLoop({ ...createFacts(createRing(5, 9)), findPrice: () => 0 }, SETTINGS, { tours: [], memory: new Map() })).toBeNull();
  });
});

describe('findLoop with less to find', () => {
  it('makes a loop out of two sites', () => {
    expect(search([[50, 50, HERB], [70, 50, HERB]])?.path.stops).toHaveLength(2);
  });

  it('counts the mobs on the way and at the sites', () => {
    const facts = createFacts([[20, 20, HERB], [40, 20, HERB], [30, 40, LOTUS]]);
    const legs = facts.paths.legs.map((ways) => new Map([...ways].map(([site, list]) => [site, list.map((leg) => ({ ...leg, mobHealth: 100, mobSeconds: 1 }))])));
    const paths = { ...facts.paths, legs, fights: new Map([[2, { health: 700, isOverwhelming: false }]]) };
    const summary = findLoop({ ...facts, paths }, SETTINGS, { tours: [], memory: new Map() })?.summary;
    expect([summary?.mobHealth, summary?.pools.find(({ nodeId }) => nodeId === LOTUS)?.mobHealth, summary?.skill]).toEqual([300, 700, 300]);
  });

  it('is never worse than a loop of other settings', () => {
    const sites = createRing(16, 20);
    const [alone, hinted] = [search(sites), search(sites, {}, [[0, 4, 8, 12], [1, 99]])];
    expect(hinted?.summary.rideSeconds).toBeLessThanOrEqual(alone?.summary.rideSeconds ?? 0);
  });
});
