// What the sources say about each item: the client of WoW Forever first, then the 1.12 game, then the Blizzard API. The client
// lists every item, but has a name and a price for only a part of them.
import type { Quality } from '../../../schema/item.ts';
import type { ClassicItem } from '../../sources/classic.ts';
import type { QuestieItem } from '../../sources/questie.ts';
import { type Row, indexRows, readNumber } from '../../table.ts';
import type { NewItem } from '../new-names.ts';

/** What the page shows of an item. */
interface ItemFacts {
  readonly name: string;
  readonly quality: Quality;
  /** Copper that a vendor pays for one. */
  readonly vendorPrice: number;
  readonly bindsOnPickup: boolean;
  readonly requiredLevel: number;
}

/** The game's numbers for what kind of item something is, such as 7 and 5 for cloth. */
interface ItemClass {
  readonly classId: number | null;
  readonly subclassId: number | null;
}

/** The client's tables about items. */
interface ItemTables {
  /** The kind and the picture of every item. */
  readonly items: readonly Row[];
  /** The name and the price of some items. */
  readonly details: readonly Row[];
  readonly looks: readonly Row[];
  /** The looks that each item can have. */
  readonly itemLooks: readonly Row[];
}

/** What the facts are looked up in. */
interface ItemBookSources {
  readonly tables: ItemTables;
  readonly classicItems: ReadonlyMap<number, ClassicItem>;
  readonly questieItems: ReadonlyMap<number, QuestieItem>;
  readonly newItems: ReadonlyMap<number, NewItem>;
  /** The items in the client that were never put into the game, such as the epics of the beta. */
  readonly neverMade: ReadonlySet<number>;
}

/** Looks up items by their ID. */
interface ItemBook {
  readonly isInGame: (itemId: number) => boolean;
  readonly findFacts: (itemId: number) => ItemFacts | null;
  readonly findClass: (itemId: number) => ItemClass;
  readonly findIcon: (itemId: number) => string | null;
  /** The most of an item that fit in one place of a bag, which is also the most that one drop can be. */
  readonly findStackSize: (itemId: number) => number;
  /** Every item that has facts, in the order of the IDs. */
  readonly listIds: () => readonly number[];
}

const QUALITIES: readonly Quality[] = ['poor', 'common', 'uncommon', 'rare', 'epic', 'legendary', 'artifact', 'heirloom'];
const BINDS_ON_PICKUP = 1;
const UNKNOWN_CLASS: ItemClass = { classId: null, subclassId: null };

const readQuality = (quality: number): Quality => QUALITIES[quality] ?? 'common';

/** The picture of each item's usual look. Most of the new gear has no picture of its own. */
const listLookIcons = ({ looks, itemLooks }: ItemTables): ReadonlyMap<number, string> => {
  const icons = new Map(looks.map((row) => [row.ID, row.DefaultIconFileDataID ?? '']));
  const found = new Map<number, string>();
  for (const row of itemLooks) {
    const itemId = readNumber(row, 'ItemID');
    if (row.ItemAppearanceModifierID === '0' || !found.has(itemId)) found.set(itemId, icons.get(row.ItemAppearanceID) ?? '');
  }
  return found;
};

const createFactFinder = ({ classicItems, questieItems, newItems }: ItemBookSources, details: ReadonlyMap<number, Row>) => (itemId: number): ItemFacts | null => {
  const row = details.get(itemId);
  if (row?.Display_lang) {
    return {
      name: row.Display_lang,
      quality: readQuality(readNumber(row, 'OverallQualityID')),
      vendorPrice: readNumber(row, 'SellPrice'),
      bindsOnPickup: readNumber(row, 'Bonding') === BINDS_ON_PICKUP,
      requiredLevel: readNumber(row, 'RequiredLevel'),
    };
  }
  const classic = classicItems.get(itemId);
  if (classic) {
    const { name, quality, vendorPrice, binding } = classic;
    return { name, quality: readQuality(quality), vendorPrice, bindsOnPickup: binding === BINDS_ON_PICKUP, requiredLevel: questieItems.get(itemId)?.requiredLevel ?? 0 };
  }
  const item = newItems.get(itemId);
  if (!item?.names.en) return null;
  return { name: item.names.en, quality: readQuality(Math.max(0, item.quality)), vendorPrice: item.vendorPrice, bindsOnPickup: item.bindsOnPickup, requiredLevel: item.requiredLevel };
};

const createItemBook = (sources: ItemBookSources): ItemBook => {
  const { tables, classicItems, newItems, neverMade } = sources;
  const items = indexRows(tables.items, 'ID');
  const details = indexRows(tables.details, 'ID');
  const lookIcons = listLookIcons(tables);
  const isInGame = (itemId: number): boolean => (items.has(itemId) || details.has(itemId)) && !neverMade.has(itemId);
  return {
    isInGame,
    findFacts: createFactFinder(sources, details),
    findClass: (itemId) => {
      const row = items.get(itemId);
      return row ? { classId: readNumber(row, 'ClassID'), subclassId: readNumber(row, 'SubclassID') } : (classicItems.get(itemId) ?? newItems.get(itemId) ?? UNKNOWN_CLASS);
    },
    findIcon: (itemId) => [items.get(itemId)?.IconFileDataID, lookIcons.get(itemId)].find((icon) => icon && icon !== '0') ?? null,
    findStackSize: (itemId) => Math.max(1, readNumber(details.get(itemId), 'Stackable') || (classicItems.get(itemId)?.stackSize ?? 1)),
    listIds: () => [...new Set([...details.keys(), ...[...classicItems.keys()].filter(isInGame), ...newItems.keys()])].toSorted((first, second) => first - second),
  };
};

export { createItemBook };
export type { ItemBook, ItemBookSources, ItemClass, ItemFacts, ItemTables };
