// QuestieDB's data for WoW Forever: who and what stands where. https://github.com/Questie/QuestieDB
import type { PipelineContext } from '../step.ts';
import { type LuaTable, type LuaValue, getNumber, getTable, getText, listNumbers, listTables, parseLuaTable } from './lua.ts';
import { type NpcRecord, type Spawns, readFriends, readSpawns } from './npc.ts';
import { readOptionalSource, readSource } from './source-file.ts';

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

/** Who gives an item. */
interface QuestieItem {
  /** The characters that drop it. */
  readonly mobIds: readonly number[];
  /** The objects that hold it. */
  readonly objectIds: readonly number[];
  readonly vendorIds: readonly number[];
  /** The level that a player needs for it, or 0. */
  readonly requiredLevel: number;
}

/** What names are looked up for. */
type NamedKind = 'npc' | 'item';

const REPOSITORY = 'https://raw.githubusercontent.com/Questie/QuestieDB/master';
const DATABASE = `${REPOSITORY}/data/Forever`;
const NAME_FOLDERS: Readonly<Record<NamedKind, string>> = { npc: 'lookupNpcs', item: 'lookupItems' };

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

const readItem = (row: LuaTable): QuestieItem => ({
  mobIds: listNumbers(getTable(row, 2)),
  objectIds: listNumbers(getTable(row, 3)),
  requiredLevel: getNumber(row, 10),
  vendorIds: listNumbers(getTable(row, 14)),
});

const readQuestieItems = async (context: PipelineContext): Promise<ReadonlyMap<number, QuestieItem>> =>
  new Map((await readRows('foreverItemDB.lua', 'itemData', context)).map(([id, row]) => [id, readItem(row)]));

/** A name stands alone, or first in a list with a title. */
const readName = (value: LuaValue): string => {
  if (typeof value === 'string') return value;
  return value instanceof Map ? getText(value, 1) : '';
};

/** The names of characters or items in another language, by ID. `locale` is the game's name for the language. */
const readQuestieNames = async (kind: NamedKind, locale: string, context: PipelineContext): Promise<ReadonlyMap<number, string>> => {
  const text = await readOptionalSource({ url: `${REPOSITORY}/l10n/Forever/${NAME_FOLDERS[kind]}/${locale}.lua`, name: `questie/${kind}_${locale}.lua` }, context);
  const start = text?.indexOf('[[return') ?? -1;
  if (!text || start < 0) return new Map();
  return new Map([...parseLuaTable(text, start)].map(([id, value]) => [Number(id), readName(value)] as const).filter(([, name]) => name !== ''));
};

export { readQuestieItems, readQuestieNames, readQuestieNpcs, readQuestieObjects };
export type { QuestieItem, QuestieNpc, QuestieObject };
