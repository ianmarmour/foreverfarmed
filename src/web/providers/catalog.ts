import { use } from 'react';
import type { IconSheets } from '../../schema/catalog.ts';
import type { Item } from '../../schema/item.ts';
import { loadIcons, loadItems } from '../files/data.ts';

/** Every item by ID. */
const useItems = (): ReadonlyMap<number, Item> => use(loadItems());
const useIcons = (): IconSheets => use(loadIcons());

export { useIcons, useItems };
