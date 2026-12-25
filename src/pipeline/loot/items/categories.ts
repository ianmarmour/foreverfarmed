// Sorts the items into the categories of the page.
import type { Quality } from '../../../schema/item.ts';
import type { Category } from '../../../schema/market.ts';
import type { ItemClass } from './item-book.ts';

/** What the category of an item depends on. */
interface CategoryFacts extends ItemClass {
  readonly name: string;
  readonly quality: Quality;
  /** Whether a profession makes it. */
  readonly isCrafted: boolean;
}

/** `farm` marks the categories that the page starts with. */
const CATEGORIES: readonly Category[] = [
  { key: 'herb', label: 'Herbs', farm: true },
  { key: 'ore', label: 'Ore & Stone', farm: true },
  { key: 'cloth', label: 'Cloth', farm: true },
  { key: 'leather', label: 'Leather', farm: true },
  { key: 'elemental', label: 'Elemental', farm: true },
  { key: 'enchanting', label: 'Enchanting', farm: true },
  { key: 'meat', label: 'Meat & Cooking', farm: true },
  { key: 'gems', label: 'Gems & Mats', farm: true },
  { key: 'quest', label: 'Quest Items', farm: true },
  { key: 'drops', label: 'Reagents & Misc', farm: true },
  { key: 'crafted', label: 'Crafted Goods', farm: false },
  { key: 'flask', label: 'Flasks & Elixirs', farm: false },
  { key: 'potion', label: 'Potions', farm: false },
  { key: 'food', label: 'Food & Drink', farm: false },
  { key: 'engineering', label: 'Engineering', farm: false },
  { key: 'weapon', label: 'Weapons', farm: false },
  { key: 'armor', label: 'Armor', farm: false },
  { key: 'recipe', label: 'Recipes & Patterns', farm: false },
  { key: 'container', label: 'Bags', farm: false },
  { key: 'junk', label: 'Junk (grey)', farm: false },
  { key: 'other', label: 'Other', farm: false },
];

/** The game's numbers for the kinds of item. */
const CLASS = { consumable: 0, container: 1, weapon: 2, armor: 4, reagent: 5, tradeGoods: 7, recipe: 9, quest: 12, miscellaneous: 15 };
const CONSUMABLES: ReadonlyMap<number | null, string> = new Map([[1, 'potion'], [2, 'flask'], [3, 'flask'], [5, 'food']]);
const ENGINEERING_GOODS: ReadonlySet<number | null> = new Set([1, 2, 3]);
const TRADE_GOODS: ReadonlyMap<number | null, string> = new Map([
  [5, 'cloth'],
  [6, 'leather'],
  [7, 'ore'],
  [8, 'meat'],
  [9, 'herb'],
  [10, 'elemental'],
  [11, 'gems'],
  [12, 'enchanting'],
]);
/** The names of trade goods that have no kind of their own. The first pattern that fits counts. */
const NAME_PATTERNS: readonly (readonly [pattern: RegExp, category: string])[] = [
  [/cloth$/i, 'cloth'],
  [/leather|hide|scale/i, 'leather'],
  [/ ore$|stone$/i, 'ore'],
  [/dust$|essence$|shard$|crystal$/i, 'enchanting'],
  [/^(elemental|essence of|heart of|core of|breath of|globe of)/i, 'elemental'],
];
const LEATHER = 6;

const isLeather = ({ classId, subclassId }: ItemClass): boolean => classId === CLASS.tradeGoods && subclassId === LEATHER;
const isQuestClass = ({ classId }: ItemClass): boolean => classId === CLASS.quest;

const findTradeGood = ({ name, subclassId, isCrafted }: CategoryFacts): string => {
  if (ENGINEERING_GOODS.has(subclassId)) return 'engineering';
  if (isCrafted) return 'crafted';
  return TRADE_GOODS.get(subclassId) ?? NAME_PATTERNS.find(([pattern]) => pattern.test(name))?.[1] ?? 'drops';
};

/** The key of an item's category. */
const findCategory = (item: CategoryFacts): string => {
  const { classId, subclassId, quality, isCrafted } = item;
  const unlessPoor = (category: string): string => (quality === 'poor' ? 'junk' : category);
  switch (classId) {
    case CLASS.consumable:
      return CONSUMABLES.get(subclassId) ?? (isCrafted ? 'crafted' : 'other');
    case CLASS.tradeGoods:
      return findTradeGood(item);
    case CLASS.quest:
      return 'quest';
    case CLASS.weapon:
      return 'weapon';
    case CLASS.recipe:
      return 'recipe';
    case CLASS.container:
      return 'container';
    case CLASS.armor:
      return unlessPoor('armor');
    case CLASS.miscellaneous:
    case CLASS.reagent:
      return unlessPoor('drops');
    default:
      return unlessPoor('other');
  }
};

export { CATEGORIES, findCategory, isLeather, isQuestClass };
export type { CategoryFacts };
