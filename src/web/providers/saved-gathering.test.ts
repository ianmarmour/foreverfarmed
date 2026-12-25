import { describe, expect, it } from 'vitest';
import { readGatherChoice, writeGatherChoice } from './saved-gathering.ts';

const DEFAULTS = { skill: 300, speed: 11.2, fall: 1, gloves: 'none', bountifulHarvest: 0 };

describe('readGatherChoice', () => {
  it.each([
    ['nothing', null, {}],
    ['a text that is no JSON', '{skill', {}],
    ['settings from before the gloves', '{"skill":250,"speed":14,"fall":2}', { skill: 250, speed: 14, fall: 2 }],
    ['a speed that nobody rides', '{"speed":99}', {}],
    ['no fall at all', '{"fall":0}', { fall: 0 }],
    ['more skill than there is', '{"skill":900}', {}],
    ['gloves with skill', '{"glove":"5","bounty":3}', { gloves: 'skill5', bountifulHarvest: 3 }],
  ])('reads %s', (_, saved, changes) => expect(readGatherChoice(saved, 'herbalism')).toEqual({ ...DEFAULTS, ...changes }));

  it('knows Lotus Claw only for herbs', () => {
    expect(readGatherChoice('{"glove":"lotus"}', 'herbalism').gloves).toBe('lotus');
    expect(readGatherChoice('{"glove":"lotus"}', 'mining').gloves).toBe('none');
  });
});

it('saves the settings as the site always has', () => {
  const saved = '{"skill":275,"speed":14,"fall":2,"glove":"2","bounty":4}';

  expect(writeGatherChoice(readGatherChoice(saved, 'mining'))).toBe(saved);
});
