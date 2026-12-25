// Checks the site's loot tables against their sources, and lists what looks wrong: `npm run audit`. With the SQL file of the
// CMaNGOS database, it checks `source/classic.json.gz` too: `npm run audit -- <ClassicDB file>.sql.gz`.
import path from 'node:path';
import { itemsSchema } from '../schema/item.ts';
import { mobsSchema } from '../schema/mob.ts';
import { checkClassic } from './audit/classic-checks.ts';
import { type PublishedLoot, checkRates } from './audit/rate-checks.ts';
import { describeClassic, describeRates, describeRecipes } from './audit/report.ts';
import { readDump } from './classic/dump.ts';
import { TABLES } from './classic/tables.ts';
import { readData } from './files.ts';
import { FOLDERS } from './folders.ts';
import { readLootPools } from './loot/pools/pool-files.ts';
import { readClassicWorld } from './sources/classic.ts';
import { readSavedDropTables } from './sources/drop-tables.ts';

const { dataFolder } = FOLDERS;
const loot: PublishedLoot = {
  items: readData(path.join(dataFolder, 'loot/items.json'), itemsSchema),
  mobs: readData(path.join(dataFolder, 'loot/mobs.json'), mobsSchema),
  pools: readLootPools(dataFolder),
};
const print = (lines: readonly string[]): void => console.log(`\n${lines.join('\n')}`);

print(describeRates(checkRates(loot, readSavedDropTables(FOLDERS))));
print(describeRecipes(loot));
const file = process.argv[2];
if (file) print(describeClassic(checkClassic(await readDump(file, [TABLES.creatureLoot, TABLES.sharedLoot]), readClassicWorld()), loot.items));
