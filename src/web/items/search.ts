import type { Item } from '../../schema/item.ts';
import type { Names } from '../text/names.ts';
import { simplifyText } from '../text/search.ts';

/** Whether every word that a player types is in an item's name, its English name, or its category, as in `recipe mooncloth`. */
const matchesItem = (itemId: number, text: string, items: ReadonlyMap<number, Item>, { findItemName }: Names): boolean => {
  const item = items.get(itemId);
  const known = simplifyText(`${findItemName(itemId)} ${item?.name ?? ''} ${item?.category ?? ''}`);
  return simplifyText(text).split(/\s+/).every((word) => known.includes(word));
};

export { matchesItem };
