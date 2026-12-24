import { describe, expect, it } from 'vitest';
import { type FoundCreature, type FoundItem, scanFile } from './scanner.ts';
import { splitTokens } from './tokens.ts';

const MAPS: ReadonlyMap<string, number> = new Map([['SILITHUS', 1451], ['HYJAL', 1500]]);

/** Reads a text and lists what it says, in order. */
const scan = (text: string, isNeverMade = false): { readonly creatures: readonly FoundCreature[]; readonly items: readonly FoundItem[] } => {
  const creatures: FoundCreature[] = [];
  const items: FoundItem[] = [];
  scanFile({ text, mapIds: MAPS, isNeverMade }, { addCreature: (creature) => creatures.push(creature), addItem: (item) => items.push(item) });
  return { creatures, items };
};

describe('splitTokens', () => {
  it('splits calls, texts, numbers, and comments, and counts the lines', () => {
    const text = 'n(12, { -- Wolf\n  [[two\nlines]], "a\\"b", x.y = 1.5 })';
    expect(splitTokens(text).map((token) => token.text)).toEqual(['n', '(', '12', ',', '{', '-- Wolf', '[[two\nlines]]', ',', '"a\\"b"', ',', 'x.y', '=', '1.5', '}', ')']);
    expect(splitTokens(text).map(({ line }) => line)).toEqual([1, 1, 1, 1, 1, 1, 2, 3, 3, 3, 3, 3, 3, 3, 3]);
  });
});

describe('scanFile', () => {
  it('gives an item to the creature around it', () => {
    const { creatures, items } = scan('n(100, {\t-- Ragnaros <Firelord>\n\tgroups = { i(17), i(18) },\n})');
    expect(items).toEqual([17, 18].map((itemId) => ({ itemId, isNeverMade: false, creatureIds: [100], objectIds: [] })));
    expect(creatures).toEqual([{ mobId: 100, name: 'Ragnaros', instance: null, placeMapIds: [], mapId: null }]);
  });

  it('gives an item to the object around it', () => {
    expect(scan('n(100, { o(200, { i(17) }) })').items).toEqual([{ itemId: 17, isNeverMade: false, creatureIds: [], objectIds: [200] }]);
  });

  it('gives an item to the creatures of a fight, and to its own', () => {
    const { items } = scan('e(5, { crs = { 100, 101 }, groups = { i(17), i(18, { cr = 102 }) } })');
    expect(items.map(({ itemId, creatureIds }) => [itemId, creatureIds])).toEqual([[17, [100, 101]], [18, [100, 101, 102]]]);
  });

  it('leaves out rewards, costs, and hidden things as drops', () => {
    expect(scan('n(100, { q(7, { i(17) }) })').items[0]).toMatchObject({ creatureIds: [], objectIds: [] });
    expect(scan('n(100, { i(18, { ["cost"] = 5 }) })').items).toEqual([{ itemId: 18, isNeverMade: false, creatureIds: [100], objectIds: [] }]);
    expect(scan('n(100, { i(18, { cost = 5 }) })').items).toEqual([]);
    expect(scan('root(ROOTS.HiddenQuestTriggers, { n(100, { i(17) }) })').items).toEqual([]);
  });

  it('notes what was never put into the game', () => {
    expect(scan('root(ROOTS.NeverImplemented, { i(17) })').items[0]?.isNeverMade).toBe(true);
    expect(scan('i(17)', true).items[0]?.isNeverMade).toBe(true);
  });

  it('finds the maps of a creature', () => {
    const text = 'n(100, { coords = { { 50.1, 20, MAP.SILITHUS }, { 51, 21, MAP.HYJAL } } }), n(101, { coord = { 1, 2, MAP.HYJAL } })';
    expect(scan(text).creatures.map(({ mobId, placeMapIds }) => [mobId, placeMapIds])).toEqual([[100, [1451, 1500]], [101, [1500]]]);
    expect(scan('m(MAP.SILITHUS, { n(100, {}) })').creatures[0]).toMatchObject({ placeMapIds: [], mapId: 1451 });
    expect(scan('header(1, { creatureID = 100, mapID = MAP.HYJAL, crs = { 101 } })').creatures.map(({ mobId, mapId }) => [mobId, mapId])).toEqual([[100, null], [101, 1500]]);
  });

  it('finds the instance around a creature', () => {
    expect(scan('inst(9, {\t-- Blackmaw Hold\n\tn(100, {\t-- Bear\n\t}),\n})').creatures).toEqual([{ mobId: 100, name: 'Bear', instance: 'Blackmaw Hold', placeMapIds: [], mapId: null }]);
  });
});
