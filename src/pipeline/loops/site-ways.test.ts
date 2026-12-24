import { describe, expect, it } from 'vitest';
import type { SiteLeg } from '../paths/paths-file.ts';
import { createSiteWays, findConnected, listWaySteps } from './site-ways.ts';

const createLeg = (site: number, rideYards: number, changes: Partial<SiteLeg> = {}): SiteLeg => ({ site, rideYards, swimYards: 0, line: 0, mobSeconds: 0, mobHealth: 0, ...changes });
const createSite = (index: number, copper = 1) => ({ index, nodes: [], copper, mobHealth: 0 });
/** The site 1 is between the sites 0 and 2, and a drop leads down to the site 3. */
const legs = new Map([
  [0, [createLeg(1, 100), createLeg(2, 500)]],
  [1, [createLeg(0, 100), createLeg(2, 100, { line: 9 }), createLeg(3, 50)]],
  [2, [createLeg(1, 0, { swimYards: 47.2, mobSeconds: 5 })]],
]);

describe('createSiteWays', () => {
  it('finds the quickest ways, also past sites that are not listed', () => {
    const { seconds } = createSiteWays(legs, 10, [createSite(0), createSite(2)], 4);
    expect(seconds.map((ways) => [...ways])).toEqual([[0, 20], [25, 0]]);
  });

  it('knows where no way leads to', () => {
    expect(createSiteWays(legs, 10, [createSite(3), createSite(0)], 4).seconds[0]?.[1]).toBe(Infinity);
  });
});

describe('listWaySteps', () => {
  it('lists the legs in order', () => {
    const sites = [createSite(0), createSite(2)];
    const ways = createSiteWays(legs, 10, sites, 4);
    expect(listWaySteps(ways, legs, sites, 0, 1).map(({ site, line }) => [site, line])).toEqual([[1, 0], [2, 9]]);
    expect(listWaySteps(ways, legs, sites, 0, 0)).toEqual([]);
  });
});

describe('findConnected', () => {
  it('leaves out sites without a way back', () => {
    const sites = [createSite(0), createSite(1), createSite(2), createSite(3, 2)];
    expect(findConnected(createSiteWays(legs, 10, sites, 4), sites)).toEqual([0, 1, 2]);
  });

  it('takes the group that earns the most', () => {
    const sites = [createSite(0), createSite(1), createSite(3, 100)];
    expect(findConnected(createSiteWays(legs, 10, sites, 4), sites)).toEqual([2]);
    expect(findConnected(createSiteWays(legs, 10, [], 4), [])).toEqual([]);
  });
});
