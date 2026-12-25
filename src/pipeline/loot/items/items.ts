// Makes the row of every item.
import type { Item, ItemOrigin } from '../../../schema/item.ts';
import { isMobSource } from '../../../schema/item.ts';
import type { ClassicWorld } from '../../sources/classic.ts';
import type { QuestieItem } from '../../sources/questie.ts';
import { findCategory, isQuestClass } from './categories.ts';
import type { ItemBook } from './item-book.ts';
import type { FoundSource } from './item-sources.ts';

/** What the rows are made from. */
interface ItemSources {
  readonly book: ItemBook;
  readonly world: Pick<ClassicWorld, 'items' | 'craftedItemIds' | 'vendorItemIds'>;
  readonly questieItems: ReadonlyMap<number, QuestieItem>;
  /** Every way to get an item, for all items. */
  readonly found: readonly FoundSource[];
}

/** Items that only the game's makers use. */
const HIDDEN_START = /^(Deprecated|DEPRECATED|zzOLD|\[PH\]|OLD)/;
const HIDDEN_WORD = /\(old\)|\bTEST\b|\bUNUSED\b/i;
/** The page shows this many sources of an item. */
const MOST_SOURCES = 12;
/** An item that a profession makes counts as crafted unless something gives it at least this often, in percent. */
const COMMON_CHANCE = 1;

const isPoorFarm = ({ source }: FoundSource): boolean => isMobSource(source) && source.isPoorFarm;
/** The units that a source counts with. A rate from a few corpses counts half. */
const weighUnits = ({ source, isRough }: FoundSource): number => (isRough ? source.units / 2 : source.units);

/** Puts good farms first, and the ones with the most units first among those. */
const compareSources = (first: FoundSource, second: FoundSource): number =>
  Number(isPoorFarm(first)) - Number(isPoorFarm(second)) || weighUnits(second) - weighUnits(first) || second.source.chance - first.source.chance;

const createItems = ({ book, world, questieItems, found }: ItemSources): ReadonlyMap<number, Item> => {
  const sourcesByItem = Map.groupBy(found, ({ itemId }) => itemId);

  const findOrigin = (itemId: number, sources: readonly FoundSource[]): ItemOrigin => {
    const isNew = !world.items.has(itemId);
    const isSold = world.vendorItemIds.has(itemId) || (isNew && (questieItems.get(itemId)?.vendorIds.length ?? 0) > 0);
    if (isSold) return 'vendor';
    if (sources.length === 0 && isNew) return 'unknown';
    return sources.slice(0, MOST_SOURCES).map(({ source }) => source);
  };

  return new Map(
    book.listIds().flatMap((itemId) => {
      const facts = book.findFacts(itemId);
      if (!facts || HIDDEN_START.test(facts.name) || HIDDEN_WORD.test(facts.name)) return [];
      const sources = (sourcesByItem.get(itemId) ?? []).toSorted(compareSources);
      const isCrafted = world.craftedItemIds.has(itemId) && !sources.some((entry) => !isPoorFarm(entry) && entry.source.chance >= COMMON_CHANCE);
      const itemClass = book.findClass(itemId);
      const item: Item = {
        ...facts,
        category: findCategory({ ...facts, ...itemClass, isCrafted }),
        icon: book.findIcon(itemId),
        origin: findOrigin(itemId, sources),
        sourceCount: sources.length,
        isQuestItem: isQuestClass(itemClass),
        isNew: !world.items.has(itemId),
        isCrafted,
      };
      return [[itemId, item] as const];
    }),
  );
};

export { createItems };
export type { ItemSources };
