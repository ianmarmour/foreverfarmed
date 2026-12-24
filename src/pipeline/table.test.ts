import { describe, expect, it } from 'vitest';
import { getRows, groupRows, indexRows, parseTable, readNumber } from './table.ts';

describe('parseTable', () => {
  it('reads each row by the names of its columns', () => {
    expect(parseTable('ID,Name\n1,Axe\n2,Bow\n')).toEqual([{ ID: '1', Name: 'Axe' }, { ID: '2', Name: 'Bow' }]);
  });

  it('keeps commas, quotes, and line breaks inside quotes', () => {
    expect(parseTable('ID,Text\r\n1,"One, ""two""\nthree"\r\n2,""')).toEqual([{ ID: '1', Text: 'One, "two"\nthree' }, { ID: '2', Text: '' }]);
  });

  it('keeps empty fields, and fills in the ones that are missing', () => {
    expect(parseTable('ID,Name,Place\n1,,Felwood\n2,Bow')).toEqual([{ ID: '1', Name: '', Place: 'Felwood' }, { ID: '2', Name: 'Bow', Place: '' }]);
  });

  it('reads nothing from an empty text', () => {
    expect(parseTable('')).toEqual([]);
  });
});

describe('readNumber', () => {
  it('reads the number in a column, or 0 when there is none', () => {
    expect(readNumber({ Level: '12.5' }, 'Level')).toBe(12.5);
    expect(readNumber({ Level: 'high' }, 'Level')).toBe(0);
    expect(readNumber({}, 'Level')).toBe(0);
    expect(readNumber(undefined, 'Level')).toBe(0);
  });
});

describe('indexRows and groupRows', () => {
  const rows = [{ ID: '1', Set: '7' }, { ID: '2', Set: '7' }];

  it('finds rows by a number', () => {
    expect(indexRows(rows, 'ID').get(2)).toBe(rows[1]);
    expect(groupRows(rows, 'Set').get(7)).toEqual(rows);
  });
});

describe('getRows', () => {
  it('reports a table that was not read', () => {
    expect(() => getRows(new Map(), 'Spell')).toThrow('The table Spell was not read.');
  });
});
