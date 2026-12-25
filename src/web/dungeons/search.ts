import type { DungeonFarm } from '../../domain/dungeon.ts';
import type { Names } from '../text/names.ts';
import { simplifyText } from '../text/search.ts';

/** The dungeons whose name, or the name of one of their best drops, has a text in it. */
const searchDungeons = (farms: readonly DungeonFarm[], text: string, { findItemName }: Names): readonly DungeonFarm[] => {
  const wanted = simplifyText(text);
  return farms.filter(({ name, topItems }) => [name, ...topItems.map(findItemName)].some((candidate) => simplifyText(candidate).includes(wanted)));
};

export { searchDungeons };
