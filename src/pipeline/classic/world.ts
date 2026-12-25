// Puts the facts about the 1.12 game together.
import type { ClassicWorld } from '../sources/classic.ts';
import { listCreatures, listInstanceSpawns } from './creatures.ts';
import type { Dump } from './dump.ts';
import { groupTables, rollTables } from './loot-chances.ts';
import { listFixtures, listObjectSpawns, listObjects, listPools } from './objects.ts';
import { listSpawnPoints } from './spawn-points.ts';
import { TABLES } from './tables.ts';

/** The spell effect that makes an item. */
const CREATES_ITEM = 24;

const sortIds = (itemIds: readonly number[]): ReadonlySet<number> => new Set(itemIds.toSorted((first, second) => first - second));

/** Lists the items that a spell makes out of others. */
const listCraftedItems = (dump: Dump): ReadonlySet<number> => {
  const crafts = dump.getRows(TABLES.spells).filter(({ reagentId, effectIds }) => reagentId > 0 && effectIds.includes(CREATES_ITEM));
  return sortIds(crafts.flatMap(({ itemIds }) => itemIds).filter((itemId) => itemId > 0));
};

/** Lists the items that a vendor never runs out of. */
const listVendorItems = (dump: Dump): ReadonlySet<number> =>
  sortIds([...dump.getRows(TABLES.vendorItems), ...dump.getRows(TABLES.vendorListItems)].filter(([, stock]) => stock === 0).map(([itemId]) => itemId));

const createClassicWorld = (dump: Dump): ClassicWorld => {
  const references = groupTables(dump.getRows(TABLES.sharedLoot));
  const points = listSpawnPoints(dump);
  const spawns = dump.getRows(TABLES.objectSpawns);
  const objects = listObjects(dump, spawns, references);
  const objectSpawns = listObjectSpawns(dump, spawns, objects);
  return {
    items: new Map(dump.getRows(TABLES.items)),
    creatures: listCreatures(dump, points, references),
    objects,
    objectSpawns,
    instanceSpawns: listInstanceSpawns(dump, points),
    fixtures: listFixtures(dump, spawns, objects),
    pools: listPools(dump, objectSpawns),
    fishing: rollTables(dump.getRows(TABLES.fishing), references),
    craftedItemIds: listCraftedItems(dump),
    vendorItemIds: listVendorItems(dump),
  };
};

export { createClassicWorld };
