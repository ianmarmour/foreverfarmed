import { describe, expect, it } from 'vitest';
import { createSite } from '../nodes/samples.ts';
import { useTestPipeline } from '../testing/server.ts';
import { createAttacker } from '../testing/zone.ts';
import { type PathFacts, createPathsKey, readSavedPaths, writeSavedPaths } from './saved-paths.ts';

const context = useTestPipeline();
const zone = { mapId: 1, box: [0, 0, 100, 100], sites: [{ index: 3, site: createSite(10, 20, [1618], 55) }], hasModels: false } as const;
const facts: PathFacts = { zone, tiles: [{ column: 31, row: 32, terrainId: 7, placementsId: 8, pictureId: 9 }], inputs: ['7.adt=ab'], attackers: [createAttacker(1, 2)] };

describe('createPathsKey', () => {
  it('changes with everything that paths depend on', () => {
    const keys = [
      facts,
      { ...facts, inputs: ['7.adt=cd'] },
      { ...facts, attackers: [] },
      { ...facts, zone: { ...zone, hasModels: true } },
      { ...facts, zone: { ...zone, sites: [{ index: 3, site: createSite(10, 21, [1618], 55) }] } },
      { ...facts, zone: { ...zone, sites: [{ index: 4, site: createSite(10, 20, [1618], 55) }] } },
    ].map(createPathsKey);
    expect(new Set(keys).size).toBe(6);
    expect(keys[0]).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('readSavedPaths', () => {
  it('reads what was written, and nothing the first time', () => {
    expect(readSavedPaths(context)).toEqual({ build: '', keys: new Map(), inputs: new Map() });
    const saved = { build: '1', keys: new Map([['40.ore', 'ab']]), inputs: new Map([['40.ore', ['7.adt=ab']]]) };
    writeSavedPaths(saved, context);
    expect(readSavedPaths(context)).toEqual(saved);
  });
});
