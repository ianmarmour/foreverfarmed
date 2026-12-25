import type { TranslatedNames } from '../../schema/catalog.ts';
import type { Item } from '../../schema/item.ts';
import type { Mob } from '../../schema/mob.ts';
import { loadItems, loadTranslatedNames } from '../files/data.ts';
import { loadOnce } from '../files/load.ts';
import type { Language } from './languages.ts';

/** The names of items and mobs in one language, or in English where it has none. */
interface Names {
  readonly language: Language;
  readonly findItemName: (itemId: number) => string;
  readonly findMobName: (mob: Pick<Mob, 'id' | 'name'>) => string;
}

const createNames = (language: Language, items: ReadonlyMap<number, Item>, translated: TranslatedNames | null): Names => ({
  language,
  findItemName: (itemId) => translated?.items.get(itemId) ?? items.get(itemId)?.name ?? `Item #${itemId}`,
  findMobName: ({ id, name }) => translated?.mobs.get(id) ?? name,
});

const loadNames = loadOnce(async (language: Language): Promise<Names> => {
  const [items, translated] = await Promise.all([loadItems(), language === 'en' ? null : loadTranslatedNames(language)]);
  return createNames(language, items, translated);
});

export { createNames, loadNames };
export type { Names };
