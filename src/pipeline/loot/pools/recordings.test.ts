import { describe, expect, it } from 'vitest';
import type { WowheadRecord } from '../../sources/wowhead.ts';
import { createClassicDrop, createCreature, createKills, createNpc, createRecord, createRecordedMob, createWorld } from '../../testing/sources.ts';
import { type RecordingSources, createRecordings } from './recordings.ts';

const [CLOTH, LEATHER, EKO, CLAW, RING] = [14047, 4304, 12430, 5100, 5200];
const CLASSES = new Map([[LEATHER, { classId: 7, subclassId: 6 }], [CLAW, { classId: 12, subclassId: 0 }]]);
const MOB = 7441;

const createSources = (changes: Partial<RecordingSources> = {}): RecordingSources => ({
  recorded: new Map(),
  pages: new Map(),
  world: createWorld(),
  npcs: new Map(),
  questItemIds: new Set(),
  findClass: (itemId) => CLASSES.get(itemId) ?? { classId: 0, subclassId: 0 },
  ...changes,
});
/** A page that says how many of 100 corpses had each item, one at a time unless it says otherwise. */
const createPage = (drops: Parameters<typeof createRecord>[2], changes: Partial<WowheadRecord> = {}): WowheadRecord => ({ ...createRecord('Totemic', 100, drops), ...changes });

describe('find', () => {
  it('knows nothing of a mob that nobody recorded', () => {
    expect(createRecordings(createSources()).find(MOB)).toBeNull();
  });

  it('adds up the groups of every size', () => {
    const groups = [createKills(10, { [CLOTH]: [4, 8] }), createKills(20, { [CLOTH]: [6, 7] }, { groupSize: 5, kills: 25, corpses: 21 })];
    const recording = createRecordings(createSources({ recorded: new Map([[MOB, createRecordedMob({ groups })]]) })).find(MOB);
    expect(recording).toMatchObject({ corpses: 30, ownCorpses: 30, items: new Map([[CLOTH, { drops: 10, units: 15 }]]) });
    // 31 of 35 kills left a corpse, and 5 more kills count at the usual 85%.
    expect(recording?.lootShare).toBeCloseTo((31 + 5 * 0.85) / 40);
  });

  it('adds the corpses of Wowhead with the usual stack of each item', () => {
    const others = createRecordedMob({ groups: [createKills(10, { [CLOTH]: [5, 10] })] });
    const loot = { total: 100, drops: new Map([[CLOTH, { seen: 30, average: null, most: 1 }], [RING, { seen: 1, average: null, most: 1 }]]) };
    const world = createWorld({ creatures: new Map([[2, createCreature({ loot: new Map([[RING, createClassicDrop(0.1, { count: 0.3 })]]) })]]) });
    const recording = createRecordings(createSources({ recorded: new Map([[1, others]]), pages: new Map([[MOB, createPage({}, { loot })]]), world })).find(MOB);
    expect(recording).toMatchObject({ corpses: 100, ownCorpses: 0 });
    expect(recording?.items.get(CLOTH)).toEqual({ drops: 30, units: 60 });
    expect(recording?.items.get(RING)?.units).toBeCloseTo(3);
  });

  it("leaves out Wowhead's counts of skins, E'ko, and quest items", () => {
    const pages = new Map([[MOB, createPage({ [LEATHER]: [20, 1, 1], [EKO]: [5, 1, 1], [CLAW]: [9, 1, 1], [CLOTH]: [1, 1, 1] })]]);
    expect([...(createRecordings(createSources({ pages })).find(MOB)?.items.keys() ?? [])]).toEqual([CLOTH]);
  });

  it('knows that elites nearly always leave a corpse', () => {
    const recordings = createRecordings(createSources({ recorded: new Map([[MOB, createRecordedMob()]]), npcs: new Map([[MOB, createNpc({ rank: 1 })]]) }));
    expect(recordings.find(MOB)?.lootShare).toBeCloseTo(0.98);
  });
});

describe('the coin of a corpse', () => {
  const findCoin = (mob: Partial<Parameters<typeof createKills>[2]>, opened: number, page?: WowheadRecord): number | null | undefined =>
    createRecordings(createSources({ recorded: new Map([[MOB, createRecordedMob({ groups: [createKills(opened, {}, mob)] })]]), pages: new Map(page ? [[MOB, page]] : []) })).find(MOB)?.coin;

  it('is the average of ten or more', () => {
    expect(findCoin({ coin: { copper: 900, drops: 8 } }, 10)).toBe(90);
    expect(findCoin({ coin: { copper: 900, drops: 8 } }, 9)).toBeNull();
    expect(findCoin({ coin: { copper: 0, drops: 0 } }, 50)).toBeNull();
  });

  it('leaves out raids', () => {
    expect(findCoin({ groupSize: 6, coin: { copper: 900, drops: 8 } }, 10)).toBeNull();
  });

  it("comes from Wowhead's corpses with coin when we have few", () => {
    expect(findCoin({}, 3, createPage({}, { coin: 100 }))).toBeCloseTo(73);
  });
});

describe('findSkins', () => {
  it("adds Wowhead's skins to our own", () => {
    const skins = { skinned: 10, items: new Map([[LEATHER, { drops: 4, units: 6 }]]) };
    const page = createPage({}, { skins: { total: 100, drops: new Map([[LEATHER, { seen: 50, average: 1.5, most: 2 }]]) } });
    const recorded = new Map([[MOB, createRecordedMob({ skins })]]);
    expect(createRecordings(createSources({ recorded })).findSkins(MOB)).toEqual(skins);
    expect(createRecordings(createSources({ recorded, pages: new Map([[MOB, page]]) })).findSkins(MOB)).toEqual({ skinned: 110, items: new Map([[LEATHER, { drops: 54, units: 81 }]]) });
  });
});

describe('isQuestDrop and isOwnOnly', () => {
  const loot = new Map([[CLAW, createClassicDrop(0.3)], [RING, createClassicDrop(0.3, { isForQuest: true })], [LEATHER, createClassicDrop(0.1)]]);
  const world = createWorld({ creatures: new Map([[1, createCreature({ loot })], [2, createCreature({ loot, skins: new Map() })]]) });
  const recordings = createRecordings(createSources({ world, questItemIds: new Set([CLOTH]) }));

  it('trusts the 1.12 table before the kind of item', () => {
    expect([recordings.isQuestDrop(1, CLAW), recordings.isQuestDrop(3, CLAW), recordings.isQuestDrop(1, RING), recordings.isQuestDrop(3, CLOTH), recordings.isQuestDrop(3, RING)]).toEqual([false, true, true, true, false]);
  });

  it('takes leather for a skin unless the 1.12 mob drops it and has no skin', () => {
    expect([recordings.isOwnOnly(1, LEATHER), recordings.isOwnOnly(2, LEATHER), recordings.isOwnOnly(3, LEATHER)]).toEqual([false, true, true]);
  });
});
