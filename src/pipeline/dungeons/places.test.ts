import { describe, expect, it } from 'vitest';
import { createDungeon } from '../../../tst/samples.ts';
import { createRecord } from '../testing/sources.ts';
import { listGuidedSpawns } from './places/guided-places.ts';
import { findSpots, listPinnedSpawns } from './places/pinned-places.ts';
import { createExchange } from './reals.ts';

describe('findSpots', () => {
  const pins = [[0, 0], [1, 0], [2, 0], [100, 0], [101, 0], [102, 0]] as const;

  it('finds the middle of each group of pins', () => {
    expect(findSpots(pins, 2)).toEqual([[1, 0], [101, 0]]);
  });

  it('gives no more spots than there are pins', () => {
    expect(findSpots([[5, 5]], 3)).toEqual([[5, 5]]);
    expect(findSpots([], 3)).toEqual([]);
  });

  it('takes pins on the same place for one spot', () => {
    expect(findSpots([[5, 5], [5, 5]], 2)).toEqual([[5, 5]]);
  });
});

describe('listPinnedSpawns', () => {
  it('turns the pins into world yards and shares the count between the spots', () => {
    const dungeons = { 'City of Dalaran': createDungeon({ mobs: [{ mobId: 1, count: 3 }, { mobId: 247126, count: 1 }, { mobId: 2, count: 5 }] }) };
    const pins = new Map([['City of Dalaran', [{ x: 0, y: 0 }, { x: 100, y: 100 }]]]);
    const records = new Map([1, 247126].map((mobId) => [mobId, { ...createRecord('Mob', 1, {}), pins }]));
    const [[name, spawns] = []] = listPinnedSpawns(dungeons, records);
    expect(name).toBe('City of Dalaran');
    expect(spawns?.mobs).toEqual([
      { mobId: 1, x: 578, y: 933.4, z: 115, count: 1.5, roams: null },
      { mobId: 1, x: -219, y: -262.1, z: 115, count: 1.5, roams: null },
      { mobId: 247126, x: 578, y: 933.4, z: 80, count: 1, roams: null },
    ]);
  });
});

describe('listGuidedSpawns', () => {
  it('places the bosses that the dungeon has', () => {
    const spawns = listGuidedSpawns({ 'Alcaz Prison': createDungeon({ bossIds: [255391, 1] }), 'Blackmaw Hold': createDungeon() });
    expect(spawns).toEqual([
      ['Alcaz Prison', { mapId: 2994, place: 'Alcaz Prison', calmIds: [], mobs: [{ mobId: 255391, x: -8886, y: 2888, z: 13.2, count: 1, roams: null }], objects: [] }],
    ]);
  });
});

describe('createExchange', () => {
  const offers = [{ itemId: 5, cost: 1 }, { itemId: 6, cost: 5 }];

  it('takes the first offer that players opened', () => {
    const crates = new Map([[6, createRecord('Crate', 200, { 70: [50, 2, 3] })]]);
    expect(createExchange({ bossIds: new Set(), offers }, crates)).toEqual({ crate: 6, cost: 5, opened: 200, items: [{ itemId: 70, units: 0.5 }] });
  });

  it('gives null when nobody did', () => {
    expect(createExchange({ bossIds: new Set(), offers }, new Map())).toBeNull();
  });
});
