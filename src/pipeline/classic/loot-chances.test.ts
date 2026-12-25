import { describe, expect, it } from 'vitest';
import type { ClassicDrop } from '../sources/classic.ts';
import { rollTables } from './loot-chances.ts';
import type { LootLine } from './tables.ts';

const createLine = (itemId: number, percent: number, changes: Partial<LootLine> = {}): LootLine => ({ tableId: 1, itemId, percent, isForQuest: false, groupId: 0, least: 1, most: 1, referenceId: null, ...changes });

/** What table 1 gives, when the other tables hold `shared`. */
const roll = (lines: readonly LootLine[], shared: ReadonlyMap<number, readonly LootLine[]> = new Map()): Readonly<Record<string, ClassicDrop>> => Object.fromEntries(rollTables(lines, shared).get(1) ?? []);

describe('rollTables', () => {
  it('counts the average stack', () => {
    expect(roll([createLine(5, 50, { least: 1, most: 3 })])).toEqual({ 5: { chance: 0.5, count: 1, isForQuest: false } });
  });

  it('marks the drops for a quest', () => {
    expect(roll([createLine(5, 80, { isForQuest: true })])[5]?.isForQuest).toBe(true);
  });

  it('gives one item of a group, where lines without a chance share the rest', () => {
    const drops = roll([createLine(5, 40, { groupId: 1 }), createLine(6, 0, { groupId: 1 }), createLine(7, 0, { groupId: 1 })]);
    expect([5, 6, 7].map((itemId) => drops[itemId]?.chance)).toEqual([0.4, 0.3, 0.3]);
  });

  it('never gives more than one item of a group', () => {
    const drops = roll([createLine(5, 80, { groupId: 1 }), createLine(6, 80, { groupId: 1 })]);
    expect([drops[5]?.chance, drops[6]?.chance]).toEqual([0.8, 0.2]);
  });

  it('rolls another table as often as the line says', () => {
    const shared = new Map([[9, [createLine(5, 50, { tableId: 9 })]]]);
    expect(roll([createLine(0, 100, { referenceId: 9, most: 2 })], shared)[5]).toEqual({ chance: 0.75, count: 1, isForQuest: false });
  });

  it('ends when a table stands for itself', () => {
    const shared = new Map([[9, [createLine(5, 10, { tableId: 9 }), createLine(0, 100, { tableId: 9, referenceId: 9 })]]]);
    expect(roll([createLine(0, 100, { referenceId: 9 })], shared)[5]?.count).toBe(0.6);
  });

  it('gives a single item of a long list at 100% each', () => {
    const drops = roll([1, 2, 3, 4, 5, 6, 7, 8].map((itemId) => createLine(itemId, 100)));
    expect(Object.values(drops).map(({ chance }) => chance)).toEqual(Array.from({ length: 8 }, () => 0.125));
  });

  it('leaves out what never drops', () => {
    expect(roll([createLine(5, 0)])).toEqual({});
  });
});
