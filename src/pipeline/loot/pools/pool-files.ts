import path from 'node:path';
import { lootVersionSchema } from '../../../schema/catalog.ts';
import { type LootPool, lootPoolsSchema } from '../../../schema/mob.ts';
import { countTo } from '../../requests/batch.ts';
import { readData } from '../../files.ts';

/** Reads the full loot table of every mob, by mob ID. The step splits them over several files. */
const readLootPools = (dataFolder: string): ReadonlyMap<number, LootPool> => {
  const folder = path.join(dataFolder, 'loot');
  const { pools } = readData(path.join(folder, 'version.json'), lootVersionSchema);
  return new Map(countTo(pools).flatMap((file) => [...readData(path.join(folder, `pool/${file}.json`), lootPoolsSchema)]));
};

export { readLootPools };
