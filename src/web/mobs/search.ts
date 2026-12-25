import type { Item } from '../../schema/item.ts';
import type { Names } from '../text/names.ts';
import { simplifyText } from '../text/search.ts';
import type { MobFarm } from './farms.ts';

/** Everything a mob can be found by: its names, where it lives, and the names of its likeliest drops. */
const listSearchTexts = ({ mob }: MobFarm, items: ReadonlyMap<number, Item>, { findItemName, findMobName }: Names): readonly string[] => [
  findMobName(mob),
  mob.name,
  mob.place,
  ...mob.topDrops.flatMap(({ itemId }) => [findItemName(itemId), items.get(itemId)?.name ?? '']),
];

const searchMobs = (farms: readonly MobFarm[], text: string, items: ReadonlyMap<number, Item>, names: Names): readonly MobFarm[] => {
  const wanted = simplifyText(text);
  if (wanted === '') return farms;
  return farms.filter((farm) => listSearchTexts(farm, items, names).some((candidate) => simplifyText(candidate).includes(wanted)));
};

export { searchMobs };
