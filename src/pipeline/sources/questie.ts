// QuestieDB's data for WoW Forever: who and what stands where. https://github.com/Questie/QuestieDB
import type { PipelineContext } from '../step.ts';
import { type LuaTable, getNumber, getTable, getText, listTables, parseLuaTable } from './lua.ts';
import { type NpcRecord, type Spawns, readFriends, readSpawns } from './npc.ts';
import { readSource } from './source-file.ts';

/** A character with what only QuestieDB knows. */
interface QuestieNpc extends NpcRecord {
  /** Its title, such as `Innkeeper`. */
  readonly title: string;
  /** Its most health, or 0 when that is not known. */
  readonly health: number;
}

/** Something in the world that players can click, such as a chest or a plant. */
interface QuestieObject {
  readonly name: string;
  readonly spawns: Spawns;
}

const DATABASE = 'https://raw.githubusercontent.com/Questie/QuestieDB/master/data/Forever';

/** The rows of one of its tables. Their columns are numbered from 1. */
const readRows = async (file: string, table: string, context: PipelineContext): Promise<readonly (readonly [id: number, row: LuaTable])[]> => {
  const text = await readSource({ url: `${DATABASE}/${file}`, name: `questie/Forever_${file}` }, context);
  const start = text.indexOf(`QuestieDB.${table} = [[return`);
  if (start < 0) throw new Error(`QuestieDB has no ${table} any more.`);
  return listTables(parseLuaTable(text, start));
};

const readNpc = (row: LuaTable): QuestieNpc => ({
  name: getText(row, 1),
  health: Math.max(getNumber(row, 2), getNumber(row, 3)),
  minLevel: getNumber(row, 4),
  maxLevel: getNumber(row, 5),
  rank: getNumber(row, 6),
  spawns: readSpawns(getTable(row, 7)),
  zoneId: getNumber(row, 9),
  factionId: getNumber(row, 12),
  friendlyTo: readFriends(row, 13),
  title: getText(row, 14),
});

const readQuestieNpcs = async (context: PipelineContext): Promise<ReadonlyMap<number, QuestieNpc>> =>
  new Map((await readRows('foreverNpcDB.lua', 'npcData', context)).map(([id, row]) => [id, readNpc(row)]));

const readQuestieObjects = async (context: PipelineContext): Promise<ReadonlyMap<number, QuestieObject>> =>
  new Map((await readRows('foreverObjectDB.lua', 'objectData', context)).map(([id, row]) => [id, { name: getText(row, 1), spawns: readSpawns(getTable(row, 4)) }]));

export { readQuestieNpcs, readQuestieObjects };
export type { QuestieNpc, QuestieObject };
