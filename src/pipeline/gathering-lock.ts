// What a player needs to open the plants and veins of the game, from the client's table of locks.
import type { Profession } from '../schema/gathering.ts';
import { type Row, readNumber } from './table.ts';

/** The profession that opens something, and the skill it takes. A lock on a quest object takes no skill. */
interface GatheringLock {
  readonly profession: Profession;
  readonly skill: number;
}

/** A lock has up to eight ways to open it. Type 2 is a skill, and its index is the skill's number. */
const LOCK_PLACES = [0, 1, 2, 3, 4, 5, 6, 7];
const SKILL_LOCK = 2;
const LOCK_SKILLS: ReadonlyMap<number, Profession> = new Map([[2, 'herbalism'], [3, 'mining']]);

const readLock = (row: Row): GatheringLock | null => {
  for (const place of LOCK_PLACES) {
    const profession = LOCK_SKILLS.get(readNumber(row, `_Index_${place}`));
    if (profession && readNumber(row, `Type_${place}`) === SKILL_LOCK) return { profession, skill: readNumber(row, `Skill_${place}`) };
  }
  return null;
};

/** The locks that herbalism or mining opens, by their row number. */
const readGatheringLocks = (rows: readonly Row[]): ReadonlyMap<number, GatheringLock> =>
  new Map(
    rows.flatMap((row) => {
      const lock = readLock(row);
      return lock ? [[readNumber(row, 'ID'), lock]] : [];
    }),
  );

export { readGatheringLocks };
export type { GatheringLock };
