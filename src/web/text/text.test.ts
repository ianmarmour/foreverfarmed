import { describe, expect, it } from 'vitest';
import { guessLanguage } from './languages.ts';
import { formatMoney, listCoins } from './money.ts';
import { formatChance, formatCount, formatRate } from './numbers.ts';
import { createSlug, simplifyText } from './search.ts';
import { formatAge, formatClock, formatDayAndClock, formatDuration, formatStopwatch } from './time.ts';

const joinCoins = (amount: number, isGoldOnly = false): string => listCoins(amount, isGoldOnly).map(({ coin, text }) => text + coin.charAt(0)).join(' ');

describe('listCoins', () => {
  it.each([
    [0, '0c'],
    [7, '7c'],
    [100, '1s'],
    [507, '5s 07c'],
    [10_000, '1g 00s'],
    [74_950, '7g 49s'],
    [1_000_000, '100g'],
    [1_004_200, '100g 42s'],
    [12_345_678, '1,234g'],
  ])('shows %i copper as %s', (amount, expected) => expect(joinCoins(amount)).toBe(expected));

  it('leaves out silver when only gold matters', () => {
    expect(joinCoins(74_950, true)).toBe('7g');
    expect(joinCoins(4950, true)).toBe('49s 50c');
  });
});

describe('formatMoney', () => {
  it('names the coins', () => {
    expect([null, 5, 1250, 74_950, 12_345_678].map(formatMoney)).toEqual(['—', '5c', '12s 50c', '7g 49s', '1,234g 56s']);
  });
});

describe('numbers', () => {
  it('shows more digits of small numbers', () => {
    expect([1234.4, 9.87, 0.0456, 0].map(formatRate)).toEqual(['1,234', '9.9', '0.05', '0']);
    expect([41.6, 9.54, 0.774, 0.0123, 0].map(formatChance)).toEqual(['42%', '9.5%', '0.77%', '0.012%', '?']);
    expect(formatCount(29_577.4)).toBe('29,577');
  });
});

describe('time', () => {
  const EVENING = 1_798_143_240;

  it('picks the largest useful unit', () => {
    expect([16, 360, 5400, 45_000, 604_800].map(formatDuration)).toEqual(['16 s', '6 min', '1.5 h', '13 h', '7 days']);
    expect([0, 62.9, 5400].map(formatStopwatch)).toEqual(['0:00', '1:02', '90:00']);
  });

  it('shows times in UTC', () => {
    expect(formatClock(EVENING)).toBe('20:14');
    expect(formatDayAndClock(EVENING)).toBe('Dec 24 20:14');
  });

  it('says how long ago something was', () => {
    expect([33 * 60, 90 * 60, 3 * 86_400, -60].map((age) => formatAge(EVENING - age, EVENING))).toEqual(['33 min ago', '1 h 30 min ago', '3 days ago', '0 min ago']);
  });
});

describe('names', () => {
  it('ignores case and accents in searches', () => expect(simplifyText('Éclat Übel')).toBe('eclat ubel'));

  it('makes addresses', () => {
    expect(["Zul'Gurub", 'Blasted Lands', "Blackrock Depths: Shadowforge", 'Terrasse des Façonneurs!'].map(createSlug)).toEqual([
      'zulgurub',
      'blasted-lands',
      'blackrock-depths-shadowforge',
      'terrasse-des-faconneurs',
    ]);
  });

  it('knows the languages of the game', () => expect(['de-AT', 'zh-TW', 'zh-CN', 'nl'].map(guessLanguage)).toEqual(['de', 'tw', 'zh', 'en']));
});
