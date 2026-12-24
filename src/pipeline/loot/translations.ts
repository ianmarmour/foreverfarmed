// The names of the items and the mobs in the other languages of the site.
import type { TranslatedNames } from '../../schema/catalog.ts';
import type { Item } from '../../schema/item.ts';
import type { Mob } from '../../schema/mob.ts';
import type { Language } from '../sources/languages.ts';
import type { NewNames } from './new-names.ts';

/** The names in one language, by ID, from each source. */
interface NameSources {
  readonly language: Language;
  readonly clientItems: ReadonlyMap<number, string>;
  readonly questieItems: ReadonlyMap<number, string>;
  readonly questieMobs: ReadonlyMap<number, string>;
  readonly newNames: NewNames;
}

/** Finds the names in a language. An item that has the same name as in English is left out. */
const translateNames = (items: ReadonlyMap<number, Item>, mobs: readonly Mob[], { language, clientItems, questieItems, questieMobs, newNames }: NameSources): TranslatedNames => ({
  items: new Map(
    [...items].flatMap(([itemId, { name }]) => {
      const translated = clientItems.get(itemId) || questieItems.get(itemId) || newNames.items.get(itemId)?.names[language];
      return translated && translated !== name ? [[itemId, translated]] : [];
    }),
  ),
  mobs: new Map(
    mobs.flatMap(({ id }) => {
      const translated = questieMobs.get(id) || newNames.mobs.get(id)?.[language];
      return translated ? [[id, translated]] : [];
    }),
  ),
});

export { translateNames };
export type { NameSources };
