import { describe, expect, it } from 'vitest';
import { createGatherSites } from './gather-sites.ts';
import { HERB, LOTUS, SETTINGS, VEIN, createFacts } from './samples.ts';

const facts = createFacts([[10, 10, HERB], [20, 10, HERB, LOTUS], [30, 10, VEIN]]);

describe('createGatherSites', () => {
  it('counts what is up at each site, and what it earns', () => {
    const { pools, sites } = createGatherSites(facts, SETTINGS);
    expect(pools).toEqual([{ nodeId: HERB, nodesUp: 0.75, respawnSeconds: 300, copper: 10_000 }, { nodeId: LOTUS, nodesUp: 0.25, respawnSeconds: 300, copper: 100_000 }]);
    expect(sites).toEqual([
      { index: 0, nodes: [{ pool: 0, chance: 0.5, seconds: 3.5 }], copper: 5000, mobHealth: 0 },
      { index: 1, nodes: [{ pool: 0, chance: 0.25, seconds: 3.5 }, { pool: 1, chance: 0.25, seconds: 3.5 }], copper: 27_500, mobHealth: 0 },
    ]);
  });

  it('leaves out what the skill is not enough for, and the other profession', () => {
    expect(createGatherSites(facts, { ...SETTINGS, skill: 150 }).pools.map(({ nodeId }) => nodeId)).toEqual([HERB]);
    expect(createGatherSites(facts, { ...SETTINGS, profession: 'mining' }).sites.map(({ index }) => index)).toEqual([2]);
  });

  it('keeps the pools of a node apart', () => {
    const pools = new Map([[HERB, [7, 8]]]);
    expect(createGatherSites({ ...facts, zone: { ...facts.zone, pools } }, { ...SETTINGS, skill: 150 }).pools.map(({ nodesUp }) => nodesUp)).toEqual([0.5, 0.25]);
  });

  it('fights at a site, and never stops where the mobs would win', () => {
    const fights = new Map([[0, { health: 3500, isOverwhelming: false }], [1, { health: 9000, isOverwhelming: true }]]);
    const { pools, sites } = createGatherSites({ ...facts, paths: { ...facts.paths, fights } }, SETTINGS);
    expect(sites.map(({ index, nodes, mobHealth }) => [index, nodes[0]?.seconds, mobHealth])).toEqual([[0, 13.5, 3500]]);
    expect(pools[0]?.nodesUp).toBe(0.75);
  });
});
