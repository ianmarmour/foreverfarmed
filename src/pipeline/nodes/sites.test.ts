import { describe, expect, it } from 'vitest';
import { createWorld } from '../testing/sources.ts';
import { FELWOOD, createArea, createSite, createSpawn } from './samples.ts';
import { assignPools } from './site-pools.ts';
import { findClosestSpawn, matchKinds, mergeSites, pickSpawns, placeNode, placePins } from './sites.ts';
import { createSpawnPools } from './spawn-pools.ts';
import { listZoneAreas } from './zone-maps.ts';

const area = createArea();

describe('listZoneAreas', () => {
  it('takes the first row that places the whole map', () => {
    const whole = { UiMin_0: '0', UiMin_1: '0', UiMax_0: '1', UiMax_1: '1', UiMapID: '1448', MapID: '1', Region_0: '0', Region_1: '0', Region_3: '1000', Region_4: '1000' };
    const rows = [{ ...whole, UiMax_0: '0.5', MapID: '7' }, whole, { ...whole, MapID: '8' }];
    const zones = new Map([[FELWOOD, { pictureId: 1448, name: 'Felwood' }], [5, { pictureId: 9, name: 'Nowhere' }]]);
    expect(listZoneAreas(zones, rows)).toEqual(new Map([[FELWOOD, area]]));
  });
});

describe('mergeSites', () => {
  it('puts places within 3 yards into one site', () => {
    const places = [{ x: 10, y: 10, nodeId: 1, height: null }, { x: 10.2, y: 10.2, nodeId: 2, height: 5 }, { x: 10.1, y: 10, nodeId: 1, height: null }, { x: 10.4, y: 10, nodeId: 1, height: null }];
    expect(mergeSites(area, places)).toEqual([createSite(10, 10, [1, 2], 5), createSite(10.4, 10, [1])]);
  });

  it('keeps a vein in a cave apart from the one above it', () => {
    const places = [{ x: 10, y: 10, nodeId: 1, height: 50 }, { x: 10, y: 10, nodeId: 1, height: 20 }];
    expect(mergeSites(area, places)).toHaveLength(2);
  });

  it('adds to the sites that are known', () => {
    expect(mergeSites(area, [{ x: 1.004, y: 2.006, nodeId: 3, height: null }], [createSite(50, 50, [1])])).toEqual([createSite(50, 50, [1]), createSite(1, 2.01, [3])]);
  });
});

describe('findClosestSpawn and pickSpawns', () => {
  const near = createSpawn(10, 10.5);
  const far = createSpawn(10, 12);

  it('finds the closest one within reach', () => {
    expect(findClosestSpawn(area, { x: 10, y: 10 }, [far, near], 10)).toBe(near);
    expect(findClosestSpawn(area, { x: 10, y: 10 }, [far], 10)).toBeNull();
  });

  it('picks the spawns on the map', () => {
    expect(pickSpawns(area, [near, createSpawn(10, 10, { mapId: 0 }), createSpawn(101, 5)])).toEqual([near]);
  });
});

describe('placeNode', () => {
  it('takes the height of the spawn at the place, and skips zones without a map', () => {
    const places = new Map([[FELWOOD, [{ x: 10, y: 10 }, { x: 90, y: 90 }]], [5, [{ x: 1, y: 1 }]]]);
    expect(placeNode(7, places, new Map([[FELWOOD, area]]), [createSpawn(10, 10.1, { z: 12.34 })])).toEqual([
      [FELWOOD, [{ x: 10, y: 10, nodeId: 7, height: 12.3 }, { x: 90, y: 90, nodeId: 7, height: null }]],
    ]);
  });
});

describe('matchKinds and placePins', () => {
  it('places the pins of the kinds that are known', () => {
    const names = new Map([[401, ['Peacebloom']], [402, ['Unknown']]]);
    const kinds = matchKinds({ profession: 'herbalism', names, pins: new Map() }, ([name]) => (name === 'Peacebloom' ? 1618 : null));
    expect(placePins([{ x: 1, y: 2, kindId: 401 }, { x: 3, y: 4, kindId: 402 }], kinds)).toEqual([{ x: 1, y: 2, nodeId: 1618, height: null }]);
  });
});

describe('assignPools', () => {
  const pools = new Map([[1, { limit: 1, parentId: 0 }], [2, { limit: 1, parentId: 0 }]]);
  const spawnPools = createSpawnPools(createWorld({ pools }));
  const places = [{ x: 90, y: 90 }, { x: 10, y: 10 }, { x: 89, y: 90 }, { x: 11, y: 10 }];

  it('takes the pool of the closest spawn', () => {
    const spawns = [createSpawn(10, 11, { poolId: 1 }), createSpawn(90, 91, { poolId: 2 }), createSpawn(89, 90)];
    expect(assignPools(area, places, spawns, spawnPools, 20)).toEqual([0, 1, 0, 1]);
  });

  it('splits the sites into neighbors when the 1.12 game had no pools', () => {
    expect(assignPools(area, places, [], spawnPools, 2)).toEqual([0, 1, 0, 1]);
  });

  it('gives null when all are in one pool', () => {
    expect(assignPools(area, places, [], spawnPools, 20)).toBeNull();
  });
});
