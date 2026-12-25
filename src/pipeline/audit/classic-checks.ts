// Compares `source/classic.json.gz` with the plain lines of the database that it is made from.
import type { Dump } from '../classic/dump.ts';
import { type LootTables, groupTables } from '../classic/loot-chances.ts';
import { type LootLine, TABLES } from '../classic/tables.ts';
import type { ClassicWorld } from '../sources/classic.ts';

/** A rate that isn't the one of its line. */
interface ClassicMismatch {
  readonly creatureId: number;
  readonly itemId: number;
  /** Percent by the line. */
  readonly percent: number;
  /** The chance in the file. */
  readonly chance: number;
}

/** How far a rate may be off, as a part of it and beyond that. */
const TOLERANCE = { part: 0.02, more: 1e-4 };
/** Tables that stand for each other end here. */
const MOST_REFERENCES = 6;

/** Lists the items that a table gives through other tables. */
const listShared = (lines: readonly LootLine[], references: LootTables, depth = 0): readonly number[] =>
  lines.flatMap(({ referenceId }) => {
    if (referenceId === null || depth > MOST_REFERENCES) return [];
    const shared = references.get(referenceId) ?? [];
    return [...shared.filter((line) => line.referenceId === null).map(({ itemId }) => itemId), ...listShared(shared, references, depth + 1)];
  });

/** Adds up the lines of each item that rolls on its own. */
const addUpPlainLines = (lines: readonly LootLine[]): ReadonlyMap<number, number> => {
  const percents = new Map<number, number>();
  for (const { itemId, percent, isForQuest, groupId, referenceId } of lines) {
    if (referenceId === null && groupId === 0 && !isForQuest && percent > 0) percents.set(itemId, (percents.get(itemId) ?? 0) + percent);
  }
  return percents;
};

/** Finds the rates that are off. Items that other tables give as well are left out, as their rates add up. */
const checkClassic = (dump: Dump, { creatures }: Pick<ClassicWorld, 'creatures'>): { readonly comparedCount: number; readonly mismatches: readonly ClassicMismatch[] } => {
  const references = groupTables(dump.getRows(TABLES.sharedLoot));
  const compared = [...groupTables(dump.getRows(TABLES.creatureLoot))].flatMap(([creatureId, lines]) => {
    const loot = creatures.get(creatureId)?.loot;
    const shared = new Set(listShared(lines, references));
    return [...addUpPlainLines(lines)].flatMap(([itemId, percent]): readonly ClassicMismatch[] => {
      const chance = loot?.get(itemId)?.chance;
      return chance === undefined || shared.has(itemId) ? [] : [{ creatureId, itemId, percent, chance }];
    });
  });
  const isOff = ({ percent, chance }: ClassicMismatch): boolean => {
    const wanted = Math.min(percent, 100) / 100;
    return Math.abs(chance - wanted) > wanted * TOLERANCE.part + TOLERANCE.more;
  };
  return { comparedCount: compared.length, mismatches: compared.filter(isOff) };
};

export { checkClassic };
export type { ClassicMismatch };
