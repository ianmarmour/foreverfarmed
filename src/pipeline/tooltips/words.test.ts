import { describe, expect, it } from 'vitest';
import { createSampleTexts, sampleGame } from './samples.ts';
import { cleanText, createWords, fillWordForms, formatNumber, pickForm, sayString } from './words.ts';

const { words } = sampleGame;

describe('pickForm', () => {
  it('picks one of two forms', () => {
    expect([0, 1, 2].map((amount) => pickForm(amount, { one: 'hour', few: 'hours', many: undefined }))).toEqual(['hours', 'hour', 'hours']);
  });

  it('picks one of the three Russian forms', () => {
    const forms = { one: 'час', few: 'часа', many: 'часов' };
    expect([1, 3, 5, 11, 12, 21, 22].map((amount) => pickForm(amount, forms))).toEqual(['час', 'часа', 'часов', 'часов', 'часов', 'час', 'часа']);
  });
});

describe('fillWordForms', () => {
  it('takes the number before the word', () => {
    expect(fillWordForms('3 |4hour:hrs; and 1 |4hour:hrs;')).toBe('3 hrs and 1 hour');
  });

  it('leaves out grammatical cases', () => {
    expect(fillWordForms('для |3-7(Маг)')).toBe('для Маг');
  });
});

describe('sayString', () => {
  it('fills in values in order', () => {
    expect(sayString(words, 'DAMAGE_TEMPLATE', '10', '19')).toBe('10 - 19 Damage');
  });

  it('fills in values by number, with decimals', () => {
    const local = { ...words, strings: new Map([['TEST', '%2$s of %1$.1f']]) };
    expect(sayString(local, 'TEST', 2, 'Rank')).toBe('Rank of 2.0');
  });

  it('says nothing for a string that the client does not have', () => {
    expect(sayString(words, 'MISSING', 1)).toBe('');
  });
});

describe('formatNumber', () => {
  it('groups digits and drops zeros at the end', () => {
    expect(formatNumber(words, 1234567)).toBe('1,234,567');
    expect(formatNumber(words, 12.5, 2)).toBe('12.5');
    expect(formatNumber(words, 100, 2)).toBe('100');
  });

  it('uses the separators of the language', () => {
    const german = { ...words, strings: new Map([['LARGE_NUMBER_SEPERATOR', '.'], ['DECIMAL_SEPERATOR', ',']]) };
    expect(formatNumber(german, 1234.5, 1)).toBe('1.234,5');
  });
});

describe('cleanText', () => {
  it('removes color codes and blank lines', () => {
    expect(cleanText(' |cffffffffWhite|r\r\n\r\ntext ')).toBe('White\ntext');
  });
});

describe('createWords', () => {
  it('finds the kinds of item by class and subclass', () => {
    expect(createWords('de', createSampleTexts()).itemKinds.get('4:1')?.DisplayName_lang).toBe('Cloth');
  });
});
