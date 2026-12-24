// Reads the data tables of game add-ons, which are written in Lua. Nothing in them is run.

/** A value in a Lua table. */
type LuaValue = null | boolean | number | string | LuaTable;
/** A table by its keys. Values without a key are numbered from 1, as in Lua. */
type LuaTable = ReadonlyMap<string | number, LuaValue>;

/** Where in a text the reader is. */
interface Cursor {
  readonly text: string;
  position: number;
}

const SPACE = /(?:[ \t\r\n]|--[^\n]*)*/y;
const NUMBER = /-?(?:0x[\da-f]+|\d*\.?\d+(?:e[-+]?\d+)?)/iy;
const STRING = /"([^"\\]*(?:\\[\s\S][^"\\]*)*)"|'([^'\\]*(?:\\[\s\S][^'\\]*)*)'/y;
const NAMED_KEY = /([a-z_]\w*)\s*=(?!=)/iy;
const WORDS = [['nil', null], ['true', true], ['false', false]] as const;
const ESCAPES: Readonly<Record<string, string>> = { n: '\n', t: '\t' };

/** Reads the text that a pattern matches here, and moves past it. */
const take = (cursor: Cursor, pattern: RegExp): RegExpExecArray | null => {
  pattern.lastIndex = cursor.position;
  const match = pattern.exec(cursor.text);
  if (match) cursor.position = pattern.lastIndex;
  return match;
};

/** Moves past a character if it is the next one. */
const skip = (cursor: Cursor, character: string): boolean => {
  take(cursor, SPACE);
  if (cursor.text[cursor.position] !== character) return false;
  cursor.position += 1;
  return true;
};

const unescapeText = (text: string): string =>
  text.includes('\\') ? text.replace(/\\(?:(\d{1,3})|([\s\S]))/g, (_, code: string | undefined, character: string) => (code ? String.fromCodePoint(Number(code)) : (ESCAPES[character] ?? character))) : text;

const readKey = (cursor: Cursor): string | number | null => {
  if (!skip(cursor, '[')) return take(cursor, NAMED_KEY)?.[1] ?? null;
  const key = readValue(cursor);
  if (!skip(cursor, ']') || !skip(cursor, '=') || (typeof key !== 'string' && typeof key !== 'number')) throw new Error(`The Lua table has no valid key at ${cursor.position}.`);
  return key;
};

const readTable = (cursor: Cursor): LuaTable => {
  const table = new Map<string | number, LuaValue>();
  let count = 0;
  while (!skip(cursor, '}')) {
    const key = readKey(cursor);
    if (key === null) count += 1;
    table.set(key ?? count, readValue(cursor));
    if (!skip(cursor, ',')) skip(cursor, ';');
  }
  return table;
};

const readValue = (cursor: Cursor): LuaValue => {
  if (skip(cursor, '{')) return readTable(cursor);
  const text = take(cursor, STRING);
  if (text) return unescapeText(text[1] ?? text[2] ?? '');
  const number = take(cursor, NUMBER);
  if (number) return Number(number[0]);
  const word = WORDS.find(([name]) => cursor.text.startsWith(name, cursor.position));
  if (!word) throw new Error(`The Lua text has something unknown at ${cursor.position}: ${cursor.text.slice(cursor.position, cursor.position + 30)}`);
  cursor.position += word[0].length;
  return word[1];
};

/** Reads the table that starts at the first brace from a position on. */
const parseLuaTable = (text: string, start = 0): LuaTable => {
  const open = text.indexOf('{', start);
  if (open < 0) throw new Error('The Lua text has no table.');
  return readTable({ text, position: open + 1 });
};

/** The number under a key, or 0 when there is none. */
const getNumber = (table: LuaTable, key: string | number): number => {
  const value = table.get(key);
  return typeof value === 'number' ? value : 0;
};

const getText = (table: LuaTable, key: string | number): string => {
  const value = table.get(key);
  return typeof value === 'string' ? value : '';
};

const isTable = (value: LuaValue | undefined): value is LuaTable => value instanceof Map;

/** The table under a key, or an empty one. */
const getTable = (table: LuaTable, key: string | number): LuaTable => {
  const value = table.get(key);
  return isTable(value) ? value : new Map();
};

/** The rows of a table by their numeric key, in the order of their numbers. */
const listTables = (table: LuaTable): readonly (readonly [id: number, row: LuaTable])[] =>
  [...table]
    .flatMap(([key, value]): (readonly [number, LuaTable])[] => (typeof key === 'number' && isTable(value) ? [[key, value]] : []))
    .toSorted(([first], [second]) => first - second);

/** The numbers in a list. */
const listNumbers = (table: LuaTable): readonly number[] => [...table.values()].filter((value) => typeof value === 'number');

export { getNumber, getTable, getText, listNumbers, listTables, parseLuaTable };
export type { LuaTable, LuaValue };
