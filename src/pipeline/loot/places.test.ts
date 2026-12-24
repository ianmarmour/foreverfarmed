import { describe, expect, it } from 'vitest';
import type { Spawns } from '../sources/npc.ts';
import { createCreature, createNpc, createRecordedMob } from '../testing/sources.ts';
import { findZone, listAreas } from './areas.ts';
import { type PlaceSources, createPlaceFinder } from './places.ts';

const AREAS = listAreas([
  { ID: '618', AreaName_lang: 'Winterspring', ContinentID: '1', ParentAreaID: '0' },
  { ID: '2243', AreaName_lang: 'Timbermaw Post', ContinentID: '1', ParentAreaID: '618' },
  { ID: '36', AreaName_lang: 'Alterac Mountains', ContinentID: '0', ParentAreaID: '0' },
  { ID: '1581', AreaName_lang: 'The Deadmines', ContinentID: '36', ParentAreaID: '0' },
  { ID: '1477', AreaName_lang: "The Temple of Atal'Hakkar", ContinentID: '0', ParentAreaID: '0' },
  { ID: '9001', AreaName_lang: 'Hall of Thanes', ContinentID: '2900', ParentAreaID: '0' },
  { ID: '1637', AreaName_lang: 'Orgrimmar', ContinentID: '1', ParentAreaID: '0' },
]);
const MAPS = [{ ID: '1452', Name_lang: 'Winterspring', Type: '3' }, { ID: '1414', Name_lang: 'Kalimdor', Type: '2' }];
const THANES_BOSS = 900;
/** Some places in each zone. */
const createSpawns = (counts: Readonly<Record<number, number>>): Spawns => new Map(Object.entries(counts).map(([zoneId, count]) => [Number(zoneId), Array.from({ length: count }, () => ({ x: 50, y: 50 }))]));

const createFinder = (changes: Partial<PlaceSources> = {}): ReturnType<typeof createPlaceFinder> =>
  createPlaceFinder({ npcs: new Map(), areas: AREAS, maps: MAPS, creatures: new Map(), findings: { creatures: new Map() }, recorded: new Map(), listBosses: () => [], ...changes });

describe('findZone', () => {
  it('goes up from a part of a zone', () => {
    expect(findZone(AREAS, 2243)?.name).toBe('Winterspring');
    expect(findZone(AREAS, 618)?.name).toBe('Winterspring');
    expect(findZone(AREAS, 1)).toBeNull();
  });
});

describe('createPlaceFinder', () => {
  const findFor = (spawns: Spawns, zoneId = 0) => createFinder({ npcs: new Map([[1, createNpc({ spawns, zoneId })]]) }).find(1);

  it('takes the zone with the most places', () => {
    expect(findFor(createSpawns({ 36: 1, 2243: 3 }))).toEqual({ name: 'Winterspring', kind: 'world' });
    expect(findFor(new Map(), 1637)).toEqual({ name: 'Orgrimmar', kind: 'town' });
  });

  it('knows the instances by their map and by their name', () => {
    expect(findFor(createSpawns({ 1581: 1 }))).toEqual({ name: 'The Deadmines', kind: 'dungeon' });
    expect(findFor(createSpawns({ 1477: 1 }))).toEqual({ name: 'Sunken Temple', kind: 'dungeon' });
  });

  it('puts the bosses of a new instance inside, wherever the client shows them', () => {
    const findings = { creatures: new Map([[5, { name: null, maps: new Map(), instance: 'The Hall of Thanes' }]]) };
    const npcs = new Map([[THANES_BOSS, createNpc({ spawns: createSpawns({ 36: 2 }) })], [1, createNpc({ spawns: createSpawns({ 9001: 1 }) })]]);
    const { find, outdoorZones } = createFinder({ findings, npcs, listBosses: () => [THANES_BOSS] });
    const thanes = { name: 'The Hall of Thanes', kind: 'dungeon' };
    expect([THANES_BOSS, 1, 5].map(find)).toEqual([thanes, thanes, thanes]);
    expect(outdoorZones).toEqual(new Map([['The Hall of Thanes', new Set(['Alterac Mountains'])]]));
  });

  it('knows the mobs that a script calls', () => {
    expect(createFinder().find(11502)).toEqual({ name: 'Molten Core', kind: 'raid' });
    expect(createFinder().find(14435)).toEqual({ name: 'Silithus', kind: 'world' });
  });

  it('falls back on the 1.12 map, the names of Alterac Valley, and the maps that players were on', () => {
    expect(createFinder({ creatures: new Map([[1, createCreature({ mapId: 409 })]]) }).find(1)).toEqual({ name: 'Molten Core', kind: 'raid' });
    expect(createFinder({ npcs: new Map([[1, createNpc({ name: 'Frostwolf Guardian' })]]) }).find(1)).toEqual({ name: 'Alterac Valley', kind: 'battleground' });
    expect(createFinder({ recorded: new Map([[1, createRecordedMob({ maps: new Map([[1414, 90], [1452, 5]]) })]]) }).find(1)).toEqual({ name: 'Winterspring', kind: 'world' });
    expect(createFinder().find(1)).toEqual({ name: 'Unknown location', kind: 'unknown' });
  });
});
