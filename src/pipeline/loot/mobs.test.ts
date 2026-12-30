import { describe, expect, it } from 'vitest';
import { createDrop } from '../../../tst/samples.ts';
import type { Mob } from '../../schema/mob.ts';
import type { RecordedMob } from '../sources/drop-tables.ts';
import { createCreature, createNpc, createRecord, createRecordedMob } from '../testing/sources.ts';
import { type MobSources, createMobs } from './mobs.ts';
import { countSpawns, mergeNpcs } from './npcs.ts';
import type { MobLoot } from './pools/pools.ts';

const MOB = 7441;
const places = new Map([[618, [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }, { x: 4, y: 4 }]]]);
const norgannon = { ...createNpc({ name: 'Ghost', spawns: places, zoneId: 618, minLevel: 60, maxLevel: 61 }), respawnSeconds: 120 };

const createRow = (changes: Partial<MobSources> = {}, loot: Partial<MobLoot> = {}, mobId = MOB): Mob | undefined => {
  const sources: MobSources = {
    questie: new Map(),
    norgannon: new Map(),
    npcs: new Map([[mobId, createNpc({ spawns: places })]]),
    creatures: new Map(),
    recorded: new Map(),
    pages: new Map(),
    findings: { creatures: new Map(), singleTargets: new Set() },
    newNames: { mobs: new Map() },
    dungeonNames: new Map(),
    findPlace: () => ({ name: 'Winterspring', kind: 'world' }),
    ...changes,
  };
  return createMobs(sources, new Map([[mobId, { drops: [createDrop()], skins: [], recording: null, ...loot }]]))[0];
};

describe('mergeNpcs', () => {
  it("adds NorgannonDB's characters where QuestieDB has no places", () => {
    const merged = mergeNpcs(new Map([[1, createNpc({ spawns: places })], [2, createNpc({ rank: 1, title: 'Shaman' })]]), new Map([[1, norgannon], [2, norgannon], [3, norgannon]]));
    expect([1, 2, 3].map((mobId) => [merged.get(mobId)?.name, countSpawns(merged.get(mobId)?.spawns)])).toEqual([['Totemic', 4], ['Totemic', 4], ['Ghost', 4]]);
    expect(merged.get(2)).toMatchObject({ rank: 1, title: 'Shaman', zoneId: 618, minLevel: 54 });
  });
});

describe('the name of a mob', () => {
  const none: Partial<MobSources> = { npcs: new Map() };

  it('comes from the first source that has one', () => {
    const page = createRecord('Bear <Old>', 1, {});
    expect(createRow()?.name).toBe('Totemic');
    expect(createRow({ ...none, pages: new Map([[MOB, page]]) })?.name).toBe('Bear');
    expect(createRow({ ...none, pages: new Map([[MOB, page]]), newNames: { mobs: new Map([[MOB, { en: 'Cub' }]]) } })?.name).toBe('Cub');
  });

  it('can stay empty for a mob that four players recorded', () => {
    const createNumbered = (count: number) => new Map([[MOB, createRecordedMob({ recorders: new Set(['ann', 'bob', 'cid', 'dee'].slice(0, count)) })]]);
    expect(createRow({ ...none, recorded: createNumbered(4) })?.name).toBe('');
    expect(createRow({ ...none, recorded: createNumbered(3) })).toBeUndefined();
  });

  it.each(['Training Dummy', '[PH] Bear', 'Guard [DNT]'])('leaves out "%s"', (name) => {
    expect(createRow({ npcs: new Map([[MOB, createNpc({ name })]]) })).toBeUndefined();
    expect(createRow({ npcs: new Map([[MOB, createNpc({ title: name })]]) })).toBeUndefined();
  });
});

describe('the spawns of a mob', () => {
  it('counts every place of a new mob, and one of a rare', () => {
    expect(createRow()).toMatchObject({ spawnCount: 4, spawnsUp: 4, respawnSeconds: null, isNew: true });
    expect(createRow({ npcs: new Map([[MOB, createNpc({ spawns: places, rank: 4 })]]), norgannon: new Map([[MOB, norgannon]]) })).toMatchObject({ rank: 'rare', spawnCount: 4, spawnsUp: 1, respawnSeconds: 120 });
  });

  it('adds the new places to those of the 1.12 game', () => {
    const creatures = new Map([[MOB, createCreature({ spawnCount: 2, spawnsUp: 1.5, respawnSeconds: 300, rank: 0 })]]);
    expect(createRow({ creatures })).toMatchObject({ spawnCount: 4, spawnsUp: 3, respawnSeconds: 300, isNew: false });
  });

  it('counts a new mob once when a quest asks for one of it and players killed it once', () => {
    const createTarget = (changes: Partial<RecordedMob>, sources: Partial<MobSources> = {}) => createRow({ findings: { creatures: new Map(), singleTargets: new Set([MOB]) }, recorded: new Map([[MOB, createRecordedMob(changes)]]), ...sources });
    expect(createTarget({ killsPerPlayer: 1 })).toMatchObject({ rank: 'normal', spawnCount: 1, spawnsUp: 1 });
    expect(createTarget({ killsPerPlayer: 4 })).toMatchObject({ spawnCount: 4, spawnsUp: 4 });
    expect(createTarget({ killsPerPlayer: null })).toMatchObject({ spawnCount: 4, spawnsUp: 4 });
    expect(createTarget({ killsPerPlayer: 1 }, { findings: { creatures: new Map(), singleTargets: new Set() } })).toMatchObject({ spawnCount: 4, spawnsUp: 4 });
  });

  it('keeps the spawns that the 1.12 game has for a mob that a quest asks for one of', () => {
    const creatures = new Map([[MOB, createCreature({ spawnCount: 4, spawnsUp: 4, rank: 0 })]]);
    expect(createRow({ creatures, findings: { creatures: new Map(), singleTargets: new Set([MOB]) }, recorded: new Map([[MOB, createRecordedMob({ killsPerPlayer: 1 })]]) })).toMatchObject({ spawnCount: 4, spawnsUp: 4 });
  });

  it('counts a mob with the name of one creature once', () => {
    expect(createRow({}, {}, 260419)).toMatchObject({ spawnCount: 1, spawnsUp: 1 });
  });

  it('trusts what players report', () => {
    expect(createRow({}, {}, 249225)).toMatchObject({ spawnCount: 1, spawnsUp: 1, respawnSeconds: 480 });
  });
});

describe('the other facts of a mob', () => {
  const recording = { corpses: 50, ownCorpses: 50, items: new Map(), coin: 200, lootShare: 0.5 };

  it('takes the levels that players saw', () => {
    expect(createRow({ recorded: new Map([[MOB, createRecordedMob({ levels: [60, 63] })]]) })).toMatchObject({ levels: { low: 60, high: 63 }, isSkullLevel: true });
    expect(createRow()).toMatchObject({ levels: { low: 54, high: 55 }, isSkullLevel: false });
  });

  it('takes the measured coin, or the middle of the 1.12 range', () => {
    const creatures = new Map([[MOB, createCreature({ coin: [10, 20] })]]);
    expect(createRow({ creatures }, { recording })).toMatchObject({ coin: 100, corpsesSeen: 50, isCoinMeasured: true });
    expect(createRow({ creatures }, { recording: { ...recording, coin: null } })).toMatchObject({ coin: 15, isCoinMeasured: false });
  });

  it('knows whom a guard helps', () => {
    expect(['A', 'AH', null].map((friendlyTo) => createRow({ npcs: new Map([[MOB, createNpc({ friendlyTo })]]) })?.isFactionNpc)).toEqual([true, false, false]);
  });

  it('shows the drops of at least 0.1%, and quest items', () => {
    const drops = [createDrop({ itemId: 1, chance: 0.1 }), createDrop({ itemId: 2, chance: 0.09 }), createDrop({ itemId: 3, chance: 0, isQuestOnly: true })];
    expect(createRow({}, { drops })).toMatchObject({ dropCount: 3, topDrops: [{ itemId: 1 }, { itemId: 3 }] });
  });

  it('guesses the damage of a new mob, and leaves out a mob without drops', () => {
    expect(createRow()?.damagePerSecond).toBe(20);
    expect(createRow({}, { drops: [] })).toBeUndefined();
  });
});
