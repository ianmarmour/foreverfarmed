import { describe, expect, it } from 'vitest';
import { createMob } from '../../../tst/samples.ts';
import { createCreature, createWorld } from '../testing/sources.ts';
import { draftDungeon, draftWings } from './draft.ts';
import { createInstanceSpawn } from './samples.ts';
import { WINGED_DUNGEONS, type WingedDungeon } from './winged.ts';

const MAP = 329;
const [GHOUL, KNIGHT, PRIEST, BARON, RAT] = [1, 2, 3, 4, 5];
const LIVE = 'Stratholme Live';
const UNDEAD = 'Stratholme Undead';
const mobs = [GHOUL, KNIGHT, PRIEST, RAT].map((id) => createMob({ id }));
const summoned = createMob({ id: BARON, spawnCount: 0 });
const createChest = (x: number, mapId = MAP) => ({ mapId, x, y: 0, z: 0, respawnSeconds: 0, poolId: 7 });
const listSpawns = (...places: readonly number[]) => places.map((x) => createInstanceSpawn(MAP, x));
const world = createWorld({
  creatures: new Map([[GHOUL, createCreature({ mapId: MAP })], [KNIGHT, createCreature({ mapId: MAP })], [RAT, createCreature({ mapId: 0 })]]),
  instanceSpawns: new Map([
    [GHOUL, [...listSpawns(0, 10, 20), createInstanceSpawn(MAP, 1000, { count: 0.5 }), createInstanceSpawn(0, 0)]],
    [KNIGHT, listSpawns(30)],
    [PRIEST, listSpawns(40)],
    [RAT, listSpawns(700)],
  ]),
  objectSpawns: new Map([[50, [createChest(900), createChest(100), createChest(0, 1)]]]),
});

describe('draftDungeon', () => {
  it('takes the map that most mobs are on and counts what stands there', () => {
    const { mapId, mobs: counted, mobSpawns, objects } = draftDungeon('Stratholme', [...mobs, summoned], world);
    expect(mapId).toBe(MAP);
    expect(counted.map(({ mob, count }) => [mob.id, count])).toEqual([[GHOUL, 3.5], [KNIGHT, 1], [PRIEST, 1], [RAT, 1], [BARON, 1]]);
    expect(mobSpawns).toHaveLength(7);
    expect(objects).toEqual([900, 100].map((x) => ({ objectId: 50, poolId: 7, x, y: 0, z: 0 })));
  });
});

describe('draftWings', () => {
  const winged: WingedDungeon = { mapId: MAP, wings: WINGED_DUNGEONS.get('Stratholme')?.wings ?? [] };
  const filing = new Map([[KNIGHT, LIVE], [PRIEST, LIVE], [GHOUL, UNDEAD], [BARON, UNDEAD]]);
  const [live, undead] = draftWings('Stratholme', winged, filing, [...mobs, summoned], world);

  it('gives an area to the wing that most kinds of mob in it are filed under', () => {
    expect(live).toMatchObject({ name: LIVE, place: 'Stratholme', groupSize: null });
    expect(live?.mobs.map(({ mob, count }) => [mob.id, count])).toEqual([[GHOUL, 3], [KNIGHT, 1], [PRIEST, 1]]);
  });

  it('gives other areas and objects to the closest wing', () => {
    expect(undead?.mobSpawns.map(({ mobId }) => mobId)).toEqual([GHOUL, RAT]);
    expect([live, undead].map((wing) => wing?.objects.map(({ x }) => x))).toEqual([[100], [900]]);
  });

  it('puts a mob without a spawn into the wing that it is filed under', () => {
    expect(undead?.mobs.map(({ mob, count }) => [mob.id, count])).toEqual([[GHOUL, 0.5], [RAT, 1], [BARON, 1]]);
  });

  it('gives nothing when no mob is filed under a wing', () => {
    expect(draftWings('Stratholme', winged, new Map(), mobs, world)).toEqual([]);
  });
});
