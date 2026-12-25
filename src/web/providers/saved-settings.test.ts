import { describe, expect, it } from 'vitest';
import { DEFAULT_MOB_FILTERS } from '../mobs/filters.ts';
import { readSettings, writeSettings } from './saved-settings.ts';

/** What the site saved before this page replaced it. */
const SAVED =
  '{"h":"us-120","lang":"fr","mf":["elite","confHigh","confMed"],"d":900,"c":5,"ly":0,"tr":7,"hl":9000,"gd":2000,"db":"0","dg":"ho","dr":"1","du":"full"}';

describe('readSettings', () => {
  it('has defaults for a new visitor', () => {
    expect(readSettings(null, 'de-DE')).toEqual({
      houseKey: null,
      language: 'de',
      mobFilters: DEFAULT_MOB_FILTERS,
      damagePerSecond: 350,
      health: 5000,
      travelSpeed: 11.2,
      layerSwaps: 10,
      minimumChance: 0,
      groupDamage: 1200,
      dungeonRun: 'boss',
      opensChests: true,
      dungeonGathering: '',
      countsReals: false,
    });
  });

  it('reads what the site has always saved, and saves it the same way', () => expect(writeSettings(readSettings(SAVED, 'en'))).toBe(SAVED));

  it.each([
    ['a text that is not JSON', 'oops'],
    ['another kind of value', '[1,2]'],
    ['values that make no sense', '{"d":-5,"tr":3,"ly":7,"c":101,"du":"half","lang":"xx"}'],
  ])('has defaults instead of %s', (_, saved) => expect(readSettings(saved, 'en')).toEqual(readSettings(null, 'en')));

  it('keeps the good values beside a bad one', () => expect(readSettings('{"d":"fast","hl":9000}', 'en')).toMatchObject({ damagePerSecond: 350, health: 9000 }));

  it('drops filters that no longer exist, and adds the confidence filters to an older choice', () => {
    expect([...readSettings('{"mf":["elite","gone"]}', 'en').mobFilters]).toEqual(['elite', 'confHigh', 'confMed']);
  });
});
