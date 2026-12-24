// The prices that loops are chosen at. The site shows what a loop earns at the prices of its reader's own auction house.
import fs from 'node:fs';
import path from 'node:path';
import { findSalePrice } from '../../domain/price.ts';
import { findMedian } from '../../domain/statistics.ts';
import type { Item } from '../../schema/item.ts';
import { houseMarketSchema, type Listing } from '../../schema/market.ts';
import { readData } from '../files.ts';
import type { PipelineContext } from '../step.ts';

/** Reads what is listed on every auction house. */
const readListings = ({ dataFolder }: PipelineContext): readonly Listing[] => {
  const folder = path.join(dataFolder, 'h');
  return fs.readdirSync(folder).filter((name) => name.endsWith('.json')).flatMap((name) => readData(path.join(folder, name), houseMarketSchema).listings);
};

/** Creates a function that finds what one unit of an item earns: the middle of all auction houses, or more at a vendor. */
const createPriceFinder = (listings: readonly Listing[], items: ReadonlyMap<number, Item>): ((itemId: number) => number) => {
  const prices = new Map<number, number[]>();
  for (const listing of listings) {
    const price = findSalePrice(listing);
    if (price !== null) prices.set(listing.itemId, [...(prices.get(listing.itemId) ?? []), price]);
  }
  return (itemId) => {
    const { origin, vendorPrice = 0 } = items.get(itemId) ?? {};
    return origin === 'vendor' ? vendorPrice : Math.max(vendorPrice, findMedian(prices.get(itemId) ?? []) ?? 0);
  };
};

export { createPriceFinder, readListings };
