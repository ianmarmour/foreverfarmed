import { useSuspenseQuery } from '@tanstack/react-query';
import { type ReactNode, createContext, useMemo } from 'react';
import type { IconSheets } from '../../schema/catalog.ts';
import type { Item } from '../../schema/item.ts';
import { iconsQuery, itemsQuery } from '../files/data.ts';
import { type Market, createMarketQuery } from '../mobs/farms.ts';
import { type Names, createNamesQuery } from '../text/names.ts';
import { useFilledContext } from './context.ts';
import { useShownLanguage } from './language.tsx';
import { useShownHouse } from './market.tsx';

/** What nearly every row of a table looks something up in. */
interface SharedData {
  readonly items: ReadonlyMap<number, Item>;
  readonly icons: IconSheets;
  readonly names: Names;
  readonly market: Market;
}

/** Props of {@link SharedDataProvider}. */
interface SharedDataProviderProps {
  readonly children: ReactNode;
}

const SharedDataContext = createContext<SharedData | null>(null);

/**
 * Shares what the rows look things up in, and suspends until it is here. Rows that each ask the cache themselves make a long
 * table a third slower to open.
 */
const SharedDataProvider = ({ children }: SharedDataProviderProps) => {
  const { data: items } = useSuspenseQuery(itemsQuery);
  const { data: icons } = useSuspenseQuery(iconsQuery);
  const { data: names } = useSuspenseQuery(createNamesQuery(useShownLanguage()));
  const { data: market } = useSuspenseQuery(createMarketQuery(useShownHouse().houseKey));
  const shared = useMemo(() => ({ items, icons, names, market }), [items, icons, names, market]);
  return <SharedDataContext value={shared}>{children}</SharedDataContext>;
};

const useSharedData = (): SharedData => useFilledContext(SharedDataContext, 'SharedDataProvider');
/** Every item by ID. */
const useItems = (): ReadonlyMap<number, Item> => useSharedData().items;
const useIcons = (): IconSheets => useSharedData().icons;
/** The game's names in the player's language. */
const useNames = (): Names => useSharedData().names;
/** The prices of the player's auction house. */
const useMarket = (): Market => useSharedData().market;

export { SharedDataProvider, useIcons, useItems, useMarket, useNames };
