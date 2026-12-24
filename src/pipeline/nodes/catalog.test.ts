import { describe, expect, it } from 'vitest';
import { createObject, createRecord, createWorld } from '../testing/sources.ts';
import type { CatalogSources } from './catalog.ts';
import { createNodeCatalog } from './catalog.ts';
import { FELWOOD, createArea, createSpawn, createType } from './samples.ts';

const HYJAL = 616;
const HYJAL_MAP = 1450;
const DREAMFOIL = 176584;
const EVENT_COPY = 180000;
const LOTUS = 176589;
const MAREFOIL = -4402;

const createSources = (changes: Partial<CatalogSources> = {}): CatalogSources => ({
  types: new Map([[DREAMFOIL, createType()], [EVENT_COPY, createType()], [LOTUS, createType({ name: 'Black Lotus', respawnSeconds: 3600 })], [MAREFOIL, createType({ name: 'Marefoil' })]]),
  areas: new Map([[FELWOOD, createArea()], [HYJAL, createArea({ name: 'Mount Hyjal', pictureId: HYJAL_MAP })]]),
  world: createWorld({
    objects: new Map([[DREAMFOIL, createObject({ spawnCount: 50 })], [EVENT_COPY, createObject({ spawnCount: 3 })]]),
    objectSpawns: new Map([[DREAMFOIL, [createSpawn(10, 10, { poolId: 1 }), createSpawn(20, 20, { poolId: 1 })]]]),
    pools: new Map([[1, { limit: 1, parentId: 0 }]]),
  }),
  objects: new Map([[DREAMFOIL, { name: '', spawns: new Map([[FELWOOD, [{ x: 10, y: 10 }]]]) }], [LOTUS, { name: '', spawns: new Map([[FELWOOD, [{ x: 30, y: 30 }, { x: 40, y: 40 }]]]) }]]),
  gatherMate: [{ profession: 'herbalism', names: new Map([[416, ['Dreamfoil']], [4402, ['Marefoil']]]), pins: new Map([[HYJAL_MAP, [{ x: 5, y: 5, kindId: 416 }]], [1448, [{ x: 5, y: 5, kindId: 416 }]]]) }],
  recorded: new Map([[566788, { ...createRecord('Marefoil', 1, {}), pins: new Map([['Mount Hyjal', [{ x: 60, y: 60 }]]]) }]]),
  ...changes,
});

describe('createNodeCatalog', () => {
  const { zones } = createNodeCatalog(createSources());

  it('takes the places of QuestieDB with the share that the pools keep up', () => {
    const felwood = zones.get(FELWOOD);
    expect(felwood?.sites.map(({ x, nodeIds, height }) => ({ x, nodeIds, height }))).toEqual([
      { x: 10, nodeIds: [DREAMFOIL], height: 0 },
      { x: 30, nodeIds: [LOTUS], height: null },
      { x: 40, nodeIds: [LOTUS], height: null },
    ]);
    expect(felwood?.shareUp.get(DREAMFOIL)).toBe(0.5);
    expect(felwood?.pools).toBeNull();
  });

  it('keeps a node with a long timer to one place', () => {
    const twoUp = createNodeCatalog(createSources({ world: createWorld() }));
    expect(twoUp.zones.get(FELWOOD)?.shareUp.get(LOTUS)).toBe(0.5);
  });

  it('takes the places of GatherMate2 and Wowhead for a new zone, with the most common node of a name', () => {
    const hyjal = zones.get(HYJAL);
    expect(hyjal?.sites.map(({ x, nodeIds }) => [x, nodeIds])).toEqual([[5, [DREAMFOIL]], [60, [MAREFOIL]]]);
    expect(hyjal?.shareUp).toEqual(new Map([[DREAMFOIL, 0.5], [MAREFOIL, 0.5]]));
  });

  it('leaves out a zone where nothing known grows', () => {
    const names = new Map([[416, ['Something Else']]]);
    const gatherMate = createSources().gatherMate.map((data) => ({ ...data, names }));
    expect([...createNodeCatalog(createSources({ gatherMate, recorded: new Map() })).zones.keys()]).toEqual([FELWOOD]);
  });
});
