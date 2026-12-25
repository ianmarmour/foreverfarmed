import { describe, expect, it } from 'vitest';
import { createClassicDrop, createCreature, createKills, createRecord, createRecordedMob, createWorld } from '../../testing/sources.ts';
import { type PoolSources, createMobLoot } from './pools.ts';
import { createRecordings } from './recordings.ts';

const [CLOTH, RING, GONE, LEATHER, NEW] = [1, 2, 3, 4, 5];
const book: PoolSources['book'] = {
  isInGame: (itemId) => itemId !== GONE,
  findClass: (itemId) => (itemId === LEATHER ? { classId: 7, subclassId: 6 } : { classId: 0, subclassId: 0 }),
  findStackSize: () => 20,
};

const createLoot = (changes: Partial<Pick<PoolSources, 'recorded' | 'pages' | 'world' | 'questieItems' | 'findings'>> = {}): ReturnType<typeof createMobLoot> => {
  const sources = { recorded: new Map(), pages: new Map(), world: createWorld(), questieItems: new Map(), findings: { creatureDrops: new Map() }, questItemIds: new Set<number>(), ...changes };
  return createMobLoot({ ...sources, book, recordings: createRecordings({ ...sources, npcs: new Map(), findClass: book.findClass }) });
};

describe('createMobLoot', () => {
  it('has the items of every source, the ones with the most units first', () => {
    const world = createWorld({ creatures: new Map([[7, createCreature({ loot: new Map([[RING, createClassicDrop(0.01)], [CLOTH, createClassicDrop(0.4)], [GONE, createClassicDrop(1)]]) })]]) });
    const questieItems = new Map([[NEW, { mobIds: [7, 8], objectIds: [], vendorIds: [], requiredLevel: 0 }], [GONE, { mobIds: [9], objectIds: [], vendorIds: [], requiredLevel: 0 }]]);
    const loot = createLoot({ world, questieItems, findings: { creatureDrops: new Map([[RING, [8]]]) } });
    expect(loot.get(7)?.drops.map(({ itemId, chance }) => [itemId, chance])).toEqual([[CLOTH, 40], [RING, 1], [NEW, 0]]);
    expect(loot.get(8)?.drops.map(({ itemId, isRateUnknown }) => [itemId, isRateUnknown])).toEqual([[NEW, true], [RING, true]]);
    expect(loot.has(9)).toBe(false);
  });

  it('uses the rate of an item on other mobs for a new drop', () => {
    const recorded = new Map([
      [7, createRecordedMob({ groups: [createKills(980, { [NEW]: [9, 9] })] })],
      [8, createRecordedMob({ groups: [createKills(1, { [NEW]: [1, 1] })] })],
    ]);
    // 10.2 of 1,001 corpses had it, so the one corpse of the second mob is pulled toward 1%.
    expect(createLoot({ recorded }).get(8)?.drops[0]).toMatchObject({ chance: expect.closeTo(1.81, 1), isRough: true });
  });

  it('leaves out the skins that Wowhead has among the drops', () => {
    const pages = new Map([[7, createRecord('Whelp', 100, { [LEATHER]: [20, 1, 1], [CLOTH]: [10, 1, 1] })]]);
    expect(createLoot({ pages }).get(7)?.drops.map(({ itemId }) => itemId)).toEqual([CLOTH]);
  });

  it('counts skins from ten corpses on, and uses the 1.12 table until then', () => {
    const creature = createCreature({ loot: new Map([[CLOTH, createClassicDrop(1)]]), skins: new Map([[LEATHER, createClassicDrop(0.5)], [GONE, createClassicDrop(0.5)]]) });
    const createSkinned = (skinned: number) => createRecordedMob({ skins: { skinned, items: new Map([[LEATHER, { drops: 8, units: 12 }]]) } });
    const world = createWorld({ creatures: new Map([[7, creature], [8, creature]]) });
    const loot = createLoot({ world, recorded: new Map([[7, createSkinned(9)], [8, createSkinned(10)], [9, createSkinned(9)]]) });
    expect([7, 8, 9].map((mobId) => loot.get(mobId)?.skins.map(({ chance, units, isSkinningMeasured }) => [chance, units, isSkinningMeasured]))).toEqual([[[50, 0.5, false]], [[80, 1.2, true]], [[88.9, 1.33, true]]]);
  });
});
