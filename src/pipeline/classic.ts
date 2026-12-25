// Makes `source/classic.json.gz` from the SQL file of the CMaNGOS database. The 1.12 game never changes, so this only runs
// again when CMaNGOS corrects something:
//
//   git clone --depth 1 https://github.com/cmangos/classic-db
//   npm run classic -- classic-db/Full_DB/ClassicDB_1_12_1_z2815.sql.gz
import { readDump } from './classic/dump.ts';
import { TABLES } from './classic/tables.ts';
import { createClassicWorld } from './classic/world.ts';
import { writeClassicWorld } from './sources/classic.ts';

const file = process.argv[2];
if (!file) throw new Error('Name the SQL file: npm run classic -- <ClassicDB file>.sql.gz');
const world = createClassicWorld(await readDump(file, Object.values(TABLES)));
writeClassicWorld(world);
console.log(`Wrote ${world.items.size} items, ${world.creatures.size} creatures, and ${world.objects.size} objects.`);
