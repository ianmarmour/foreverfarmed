import { describe, expect, it } from 'vitest';
import { createDrop, createItem, createMob } from '../../../../tst/samples.ts';
import type { ItemSource } from '../../../schema/item.ts';
import { createClassicDrop, createObject, createRecord, createWorld } from '../../testing/sources.ts';
import { listAreas } from '../areas.ts';
import type { ItemBook } from './item-book.ts';
import { type FoundSource, type GatherSources, listGatherSources, listMobSources } from './item-sources.ts';
import { createItems } from './items.ts';
import { translateNames } from '../translations.ts';

const [CLOTH, HERB, ORE, GEM, FISH] = [1, 2, 3, 4, 5];
const HERB_LOCK = { ID: '29', Type_0: '2', _Index_0: '2', Skill_0: '270' };
const ORE_LOCK = { ID: '30', Type_0: '2', _Index_0: '3', Skill_0: '0', Type_1: '2', _Index_1: '3', Skill_1: '1' };

describe('listMobSources', () => {
  it('lists drops with a rate, and skins', () => {
    const loot = new Map([[1, { drops: [createDrop({ isRough: true }), createDrop({ itemId: 9, chance: 0 })], skins: [createDrop({ itemId: 8, chance: 40, units: 0.6 })], recording: null }]]);
    expect(listMobSources([createMob({ id: 1 }), createMob({ id: 2 })], loot)).toEqual([
      { itemId: 1, source: { kind: 'loot', mobId: 1, chance: 50, units: 0.5, isPoorFarm: false }, isRough: true },
      { itemId: 8, source: { kind: 'skinning', mobId: 1, chance: 40, units: 0.6, isPoorFarm: false }, isRough: false },
    ]);
  });

  it.each([{ rank: 'rare' }, { rank: 'boss' }, { isFactionNpc: true }, { isEventOnly: true }, { isSummoned: true }, { isSkullLevel: true }, { placeKind: 'raid' }, { placeKind: 'town' }] as const)('takes %o for a poor farm', (changes) => {
    const [found] = listMobSources([createMob({ id: 1, ...changes })], new Map([[1, { drops: [createDrop()], skins: [], recording: null }]]));
    expect(found?.source).toMatchObject({ isPoorFarm: true });
  });
});

describe('listGatherSources', () => {
  const list = (changes: Partial<GatherSources> = {}): readonly (readonly [itemId: number, source: ItemSource])[] =>
    listGatherSources({
      world: createWorld(),
      objects: new Map(),
      questieItems: new Map(),
      locks: [HERB_LOCK, { ...ORE_LOCK, Skill_0: '230' }],
      recorded: new Map(),
      areas: listAreas([{ ID: '618', AreaName_lang: 'Winterspring' }, { ID: '361', AreaName_lang: 'Felwood' }]),
      ...changes,
    }).map(({ itemId, source }) => [itemId, source]);

  it('uses the 1.12 rates of a plant that nobody recorded', () => {
    const world = createWorld({ objects: new Map([[10, createObject({ loot: new Map([[HERB, createClassicDrop(1, { count: 1.5 })]]) })]]) });
    const objects = new Map([[10, { name: 'Dreamfoil', spawns: new Map([[618, []], [361, []]]) }]]);
    expect(list({ world, objects })).toEqual([[HERB, { kind: 'herbalism', name: 'Dreamfoil', place: '2 zones', skill: 270, chance: 100, units: 1.5 }]]);
  });

  it('gives a vein only what players recorded', () => {
    const loot = new Map([[ORE, createClassicDrop(1)], [GEM, createClassicDrop(0.5)]]);
    const world = createWorld({ objects: new Map([[10, createObject({ name: 'Ooze Covered Thorium Vein', lockId: 30, loot })]]) });
    const recorded = new Map([[11, createRecord('Small Thorium Vein', 2000, { [ORE]: [2000, 1.5, 2], [FISH]: [1, 1, 1] })]]);
    expect(list({ world, recorded })).toEqual([[ORE, { kind: 'mining', name: 'Ooze Covered Thorium Vein', place: '', skill: 230, chance: 100, units: 1.5 }]]);
  });

  it('knows schools of fish, open water, and the new plants', () => {
    const world = createWorld({
      objects: new Map([[10, createObject({ name: 'Oily Blackmouth School', lockId: 0, loot: new Map([[FISH, createClassicDrop(0.8)]]) })], [11, createObject({ name: 'Old Chest', lockId: 0, loot: new Map([[GEM, createClassicDrop(1)]]) })]]),
      fishing: new Map([[618, new Map([[FISH, createClassicDrop(0.3)]])], [1, new Map([[FISH, createClassicDrop(0.3)]])]]),
    });
    const recorded = new Map([[566788, createRecord('Marefoil', 100, { [HERB]: [100, 2, 3] })]]);
    expect(list({ world, recorded })).toEqual([
      [FISH, { kind: 'fishing', name: 'Oily Blackmouth School', place: '', skill: 0, chance: 80, units: 0.8 }],
      [HERB, { kind: 'herbalism', name: 'Marefoil', place: 'Mount Hyjal', skill: 300, chance: 100, units: 2 }],
      [FISH, { kind: 'fishing', name: '', place: 'Winterspring', skill: 0, chance: 30, units: 0.3 }],
    ]);
  });
});

describe('createItems', () => {
  const createSource = (mobId: number, units: number, changes: Partial<FoundSource> = {}, isPoorFarm = false): FoundSource => ({ itemId: CLOTH, source: { kind: 'loot', mobId, chance: 50, units, isPoorFarm }, isRough: false, ...changes });
  const createRow = (found: readonly FoundSource[], world = createWorld(), name = 'Runecloth', vendorIds: readonly number[] = []) => {
    const facts = { name, quality: 'common', vendorPrice: 1, bindsOnPickup: false, requiredLevel: 0 } as const;
    const book: ItemBook = { isInGame: () => true, findFacts: () => facts, findClass: () => ({ classId: 7, subclassId: 5 }), findIcon: () => null, findStackSize: () => 1, listIds: () => [CLOTH] };
    return createItems({ book, world, questieItems: new Map([[CLOTH, { mobIds: [], objectIds: [], vendorIds, requiredLevel: 0 }]]), found }).get(CLOTH);
  };
  const old = createWorld({ items: new Map([[CLOTH, { name: '', vendorPrice: 1, binding: 0, classId: 7, subclassId: 5, quality: 1, stackSize: 20 }]]) });

  it('puts good farms first, and halves the units of rough rates', () => {
    const origin = createRow([createSource(1, 9, {}, true), createSource(2, 1), createSource(3, 3, { isRough: true }), createSource(4, 2)])?.origin;
    expect(Array.isArray(origin) && origin.map((source) => 'mobId' in source && source.mobId)).toEqual([4, 3, 2, 1]);
  });

  it('keeps 12 sources and counts them all', () => {
    const row = createRow(Array.from({ length: 15 }, (_, index) => createSource(index, 1)));
    expect(row?.origin).toHaveLength(12);
    expect(row?.sourceCount).toBe(15);
  });

  it('says where an item without a mob comes from', () => {
    expect(createRow([])?.origin).toBe('unknown');
    expect(createRow([], old)?.origin).toEqual([]);
    expect(createRow([], createWorld(), 'Runecloth', [66])?.origin).toBe('vendor');
    expect(createRow([createSource(1, 1)], { ...old, vendorItemIds: new Set([CLOTH]) })).toMatchObject({ origin: 'vendor', sourceCount: 1 });
  });

  it('takes an item for crafted when nothing common gives it', () => {
    const world = { ...old, craftedItemIds: new Set([CLOTH]) };
    expect(createRow([createSource(1, 1, {}, true)], world)).toMatchObject({ isCrafted: true, category: 'crafted', isNew: false });
    expect(createRow([createSource(1, 1)], world)).toMatchObject({ isCrafted: false, category: 'cloth' });
  });

  it.each(['Deprecated Sword', 'Monster TEST', 'Ring (old)'])('leaves out "%s"', (name) => {
    expect(createRow([], old, name)).toBeUndefined();
  });
});

describe('translateNames', () => {
  it('takes the first source that has a name, unless it is the English one', () => {
    const items = new Map([[1, createItem()], [2, createItem()], [3, createItem()], [4, createItem()]]);
    const newItem = { names: { de: 'Neu' }, quality: 1, vendorPrice: 0, bindsOnPickup: false, requiredLevel: 0, classId: null, subclassId: null };
    const names = translateNames(items, [createMob({ id: 7 }), createMob({ id: 8 }), createMob({ id: 9 })], {
      language: 'de',
      clientItems: new Map([[1, 'Runenstoff'], [2, ''], [4, 'Runecloth']]),
      questieItems: new Map([[1, 'Anders'], [2, 'Stoff']]),
      questieMobs: new Map([[7, 'Wache']]),
      newNames: { items: new Map([[3, newItem]]), mobs: new Map([[8, { de: 'Wolf' }]]) },
    });
    expect(names).toEqual({ items: new Map([[1, 'Runenstoff'], [2, 'Stoff'], [3, 'Neu']]), mobs: new Map([[7, 'Wache'], [8, 'Wolf']]) });
  });
});
