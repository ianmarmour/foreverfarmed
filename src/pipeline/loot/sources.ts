// Downloads and reads everything that the loot tables are made from.
import fs from 'node:fs';
import path from 'node:path';
import { type Findings, readAllTheThings } from '../sources/all-the-things/database.ts';
import { type ClassicWorld, readClassicWorld } from '../sources/classic.ts';
import { type ClientTables, readClientTable, updateClientTables } from '../sources/client-tables.ts';
import { type DropTables, readDropTables } from '../sources/drop-tables.ts';
import { type NorgannonNpc, readNorgannonNpcs } from '../sources/norgannon.ts';
import { type QuestieItem, type QuestieNpc, type QuestieObject, readQuestieItems, readQuestieNpcs, readQuestieObjects } from '../sources/questie.ts';
import { type WowheadRecords, readWowheadRecords } from '../sources/wowhead.ts';
import type { PipelineContext } from '../step.ts';
import { type ItemTables } from './items/item-book.ts';
import { type NewNames, findNewNames } from './new-names.ts';

/** Everything that was read. */
interface LootSources {
  readonly tables: ClientTables;
  readonly itemTables: ItemTables;
  readonly dropTables: DropTables;
  readonly npcs: ReadonlyMap<number, QuestieNpc>;
  readonly items: ReadonlyMap<number, QuestieItem>;
  readonly objects: ReadonlyMap<number, QuestieObject>;
  readonly norgannon: ReadonlyMap<number, NorgannonNpc>;
  readonly findings: Findings;
  readonly pages: WowheadRecords;
  readonly world: ClassicWorld;
  readonly newNames: NewNames;
}

/** The files that a change of the loot tables can come from. */
const listInputs = ({ folder }: ClientTables, { stateFolder }: PipelineContext): readonly string[] => [
  ...['droptables', 'questie', 'norgannon', 'att.json'].map((name) => path.join(stateFolder, 'src', name)),
  path.join(stateFolder, 'creatures.json'),
  path.join(stateFolder, 'items-api.json'),
  // The folder also has the time of the last download, which says nothing about the tables.
  ...fs.readdirSync(folder).filter((name) => name.endsWith('.csv')).map((name) => path.join(folder, name)),
  ...['classic.json.gz', 'wowhead.json'].map((name) => path.resolve(import.meta.dirname, '../../../source', name)),
];

/** The items that players recorded. */
const listRecordedItems = ({ mobs }: DropTables): ReadonlySet<number> =>
  new Set([...mobs.values()].flatMap(({ groups, skins }) => [...groups.flatMap(({ items }) => [...items.keys()]), ...(skins?.items.keys() ?? [])]));

const readLootSources = async (context: PipelineContext): Promise<LootSources> => {
  const dropTables = await readDropTables(context);
  const npcs = await readQuestieNpcs(context);
  const items = await readQuestieItems(context);
  const objects = await readQuestieObjects(context);
  const norgannon = await readNorgannonNpcs(context);
  const tables = await updateClientTables(context);
  const findings = await readAllTheThings(context);
  const world = readClassicWorld();
  const details = readClientTable(tables, 'ItemSparse');
  const knownItems = new Set([...details.map(({ ID }) => Number(ID)), ...world.items.keys()]);
  const unknown = { mobIds: [...dropTables.mobs.keys()].filter((mobId) => !npcs.has(mobId)), itemIds: [...listRecordedItems(dropTables)].filter((itemId) => !knownItems.has(itemId)) };
  return {
    tables,
    itemTables: { items: readClientTable(tables, 'Item'), details, looks: readClientTable(tables, 'ItemAppearance'), itemLooks: readClientTable(tables, 'ItemModifiedAppearance') },
    dropTables,
    npcs,
    items,
    objects,
    norgannon,
    findings,
    pages: readWowheadRecords(),
    world,
    newNames: await findNewNames(unknown, context),
  };
};

export { listInputs, readLootSources };
export type { LootSources };
