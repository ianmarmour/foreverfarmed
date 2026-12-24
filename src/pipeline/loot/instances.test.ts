import { describe, expect, it } from 'vitest';
import { createDrop, createMob } from '../../../tst/samples.ts';
import type { Mob } from '../../schema/mob.ts';
import { markRaids, nameMobs, placeByLoot, placeByRecorders } from './instances.ts';

const createLost = (id: number, changes: Partial<Mob> = {}): Mob => createMob({ id, place: 'Unknown location', placeKind: 'unknown', ...changes });
const createInside = (id: number, place: string, changes: Partial<Mob> = {}): Mob => createMob({ id, place, placeKind: 'dungeon', ...changes });

describe('placeByLoot', () => {
  const mobs = [createInside(1, 'Scholomance'), createInside(2, 'Stratholme'), createLost(3)];
  const place = (loot: Readonly<Record<number, readonly number[]>>, chance = 5): string | undefined =>
    placeByLoot(mobs, (mobId) => (loot[mobId] ?? []).map((itemId) => createDrop({ itemId, chance })))[2]?.place;

  it('takes the instance that shares three drops and most of them', () => {
    expect(place({ 1: [10, 11, 12], 2: [12], 3: [10, 11, 12] })).toBe('Scholomance');
  });

  it('leaves a mob alone when it shares few drops, drops of two instances, or world drops', () => {
    expect(place({ 1: [10, 11], 3: [10, 11] })).toBe('Unknown location');
    expect(place({ 1: [10, 11, 12], 2: [10, 11, 12], 3: [10, 11, 12] })).toBe('Unknown location');
    expect(place({ 1: [10, 11, 12], 3: [10, 11, 12] }, 0.1)).toBe('Unknown location');
  });
});

describe('placeByRecorders', () => {
  const [ANN, BOB, CID, DEE, EVE] = ['ann', 'bob', 'cid', 'dee', 'eve'];
  const crew = [ANN, BOB, CID, DEE];
  const recorders = new Map([[1, new Set(crew)], [2, new Set([EVE])], [3, new Set(crew)], [4, new Set([ANN, BOB, CID])], [5, new Set(crew)], [6, new Set(crew)]]);
  const mobs = [
    createInside(1, 'City of Dalaran'),
    createInside(2, 'Uldaman'),
    createLost(3),
    createLost(4),
    createMob({ id: 5, place: 'Alterac Mountains', isNew: true }),
    createMob({ id: 6, place: 'Winterspring', isNew: true }),
  ];
  const outdoorZones = new Map([['City of Dalaran', new Set(['Alterac Mountains'])]]);
  const placed = placeByRecorders(mobs, { findRecorders: (mobId) => recorders.get(mobId) ?? new Set(), outdoorZones });

  it('takes the instance that the same players recorded', () => {
    expect(placed[2]).toMatchObject({ place: 'City of Dalaran', placeKind: 'dungeon' });
  });

  it('needs four players', () => {
    expect(placed[3]?.placeKind).toBe('unknown');
  });

  it('moves a new outdoor mob only from a zone that the client shows the instance in', () => {
    expect(placed.slice(4).map(({ place }) => place)).toEqual(['City of Dalaran', 'Winterspring']);
  });
});

describe('nameMobs', () => {
  it('keeps a mob without a name only in an instance', () => {
    expect(nameMobs([createMob(), createMob({ name: '' }), createInside(1, 'Uldaman', { name: '' })]).map(({ name }) => name)).toEqual(['Winterfall Totemic', 'Unnamed mob']);
  });
});

describe('markRaids', () => {
  it('makes a raid of a new dungeon with a boss of level 63', () => {
    const boss: Partial<Mob> = { rank: 'boss', levels: { low: 63, high: 63 } };
    const mobs = [createInside(1, 'Hyjal Depths', boss), createInside(2, 'Hyjal Depths'), createInside(3, 'Stratholme', boss), createInside(4, 'Uldaman', { rank: 'boss' })];
    expect(markRaids(mobs).map(({ placeKind }) => placeKind)).toEqual(['raid', 'raid', 'dungeon', 'dungeon']);
  });
});
