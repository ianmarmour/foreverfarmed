// Works out how often the loot tables of the 1.12 game give each item, by the rules of the CMaNGOS server.
import { roundTo } from '../round.ts';
import type { ClassicLoot } from '../sources/classic.ts';
import type { LootLine } from './tables.ts';

/** Loot tables by their ID. */
type LootTables = ReadonlyMap<number, readonly LootLine[]>;

/** What an item adds up to over all lines that give it. */
interface ItemTotal {
  readonly chance: number;
  readonly count: number;
  readonly isForQuest: boolean;
}

/** The line that gives something, and the chance that it does. */
interface Roll {
  readonly line: LootLine;
  readonly chance: number;
}

/** Tables that stand for each other end here. */
const MOST_REFERENCES = 6;

/** Rolls one group, which gives a single item: the lines with a chance come first, and the others share what is left. */
const rollGroup = (lines: readonly LootLine[]): readonly Roll[] => {
  const rolls: Roll[] = [];
  let left = 1;
  for (const line of lines.filter(({ percent }) => percent !== 0)) {
    const chance = Math.min(line.percent / 100, left);
    left -= chance;
    rolls.push({ line, chance });
  }
  const even = lines.filter(({ percent }) => percent === 0);
  return [...rolls, ...even.map((line) => ({ line, chance: left / even.length }))];
};

/**
 * Tells whether lines without a group are meant to be one. The world drop table 34010 has 33 green items at 100% each, where one
 * drops. Ordinary tables add up to more than 100% too, but not with every line at 100%.
 */
const isHiddenGroup = (lines: readonly LootLine[]): boolean => lines.length > 5 && lines.every(({ referenceId, least, percent }) => referenceId === null && least > 0 && percent >= 100);

const listRolls = (lines: readonly LootLine[]): readonly Roll[] => {
  const loose = lines.filter(({ groupId }) => groupId === 0);
  const groups = [...Map.groupBy(lines.filter(({ groupId }) => groupId !== 0), ({ groupId }) => groupId).values()];
  if (isHiddenGroup(loose)) return [...groups, loose.map((line) => ({ ...line, percent: 0 }))].flatMap(rollGroup);
  return [...loose.map((line) => ({ line, chance: Math.min(line.percent, 100) / 100 })), ...groups.flatMap(rollGroup)];
};

/** Adds what a table gives to the totals. `factor` is how often the table itself is rolled. */
const addTable = (totals: Map<number, ItemTotal>, lines: readonly LootLine[], references: LootTables, factor = 1, depth = 0): void => {
  if (depth > MOST_REFERENCES) return;
  for (const { line, chance } of listRolls(lines)) {
    const { itemId, isForQuest, least, most, referenceId } = line;
    if (referenceId === null) {
      const total = totals.get(itemId) ?? { chance: 0, count: 0, isForQuest: false };
      totals.set(itemId, {
        chance: 1 - (1 - total.chance) * (1 - Math.min(1, factor * chance)),
        count: total.count + (factor * chance * (least + Math.max(most, least))) / 2,
        isForQuest: total.isForQuest || isForQuest,
      });
    } else {
      const shared = references.get(referenceId) ?? [];
      for (let roll = 0; roll < Math.max(most, 1); roll += 1) addTable(totals, shared, references, factor * chance, depth + 1);
    }
  }
};

const rollTable = (lines: readonly LootLine[], references: LootTables): ClassicLoot => {
  const totals = new Map<number, ItemTotal>();
  addTable(totals, lines, references);
  return new Map([...totals].filter(([, { chance }]) => chance > 0).map(([itemId, { chance, count, isForQuest }]) => [itemId, { chance: roundTo(chance, 5), count: roundTo(count, 5), isForQuest }]));
};

const groupTables = (lines: readonly LootLine[]): LootTables => Map.groupBy(lines, ({ tableId }) => tableId);

/** Works out every table of a kind, by its ID. */
const rollTables = (lines: readonly LootLine[], references: LootTables): ReadonlyMap<number, ClassicLoot> =>
  new Map([...groupTables(lines)].map(([tableId, table]) => [tableId, rollTable(table, references)]));

export { groupTables, rollTables };
export type { LootTables };
