import { describe, expect, it } from 'vitest';
import { getNumber, getTable, getText, listNumbers, listTables, parseLuaTable } from './lua.ts';

describe('parseLuaTable', () => {
  it('numbers values without a key from 1', () => {
    expect([...parseLuaTable('{5, "two", nil, true, false}')]).toEqual([[1, 5], [2, 'two'], [3, null], [4, true], [5, false]]);
  });

  it('reads every kind of key and number', () => {
    const table = parseLuaTable('{ [12] = -1.5, ["a b"] = 2e3, name = 0x10; [7]=.5 }');
    expect([...table]).toEqual([[12, -1.5], ['a b', 2000], ['name', 16], [7, 0.5]]);
  });

  it('skips comments and starts at the first brace', () => {
    expect(getNumber(parseLuaTable('local x = 3 -- text\nreturn {\n -- one }\n 1, -- two\n}'), 1)).toBe(1);
  });

  it('reads escaped characters', () => {
    expect(getText(parseLuaTable(String.raw`{"a\"b\n\065\\", 'c\'d'}`), 1)).toBe('a"b\nA\\');
    expect(getText(parseLuaTable(String.raw`{'c\'d'}`), 1)).toBe("c'd");
  });

  it.each(['no table', '{1, what}', '{[{}] = 1}', '{"open}'])('reports "%s"', (text) => {
    expect(() => parseLuaTable(text)).toThrow('The Lua');
  });
});

describe('the values of a table', () => {
  const table = parseLuaTable('{ [20] = {1}, [3] = {2}, name = "x", rows = {4}, [5] = 6 }');

  it('gives an empty value for one that is missing or of another kind', () => {
    expect(getNumber(table, 'name')).toBe(0);
    expect(getText(table, 5)).toBe('');
    expect(getTable(table, 'missing').size).toBe(0);
    expect(getNumber(getTable(table, 'rows'), 1)).toBe(4);
  });

  it('lists the numbers in a list', () => {
    expect(listNumbers(parseLuaTable('{3, "a", 5, nil}'))).toEqual([3, 5]);
  });

  it('lists the rows by number', () => {
    expect(listTables(table).map(([id, row]) => [id, getNumber(row, 1)])).toEqual([[3, 2], [20, 1]]);
  });
});
