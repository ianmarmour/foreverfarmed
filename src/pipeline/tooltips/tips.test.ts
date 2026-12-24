import { describe, expect, it } from 'vitest';
import { translateRows } from './tips.ts';

describe('translateRows', () => {
  it('takes the texts of a language and keeps the English ones that it lacks', () => {
    const english = [{ ID: '1', Name_lang: 'Axe', Level: '5' }, { ID: '2', Name_lang: 'Bow', Level: '6' }, { ID: '3', Name_lang: 'Cap', Level: '7' }];
    const german = [{ ID: '1', Name_lang: 'Axt', Level: '1' }, { ID: '2', Name_lang: '', Level: '1' }];
    expect(translateRows('SpellName', english, german)).toEqual([
      { ID: '1', Name_lang: 'Axt', Level: '5' },
      { ID: '2', Name_lang: 'Bow', Level: '6' },
      { ID: '3', Name_lang: 'Cap', Level: '7' },
    ]);
  });

  it.each([
    ['ItemSubClass', { ClassID: '4', SubClassID: '1' }],
    ['GlobalStrings', { BaseTag: 'SPEED' }],
  ] as const)('finds the rows of %s by their own columns', (name, key) => {
    expect(translateRows(name, [{ ...key, ID: '1', Text_lang: 'one' }], [{ ...key, ID: '9', Text_lang: 'eins' }])).toEqual([{ ...key, ID: '1', Text_lang: 'eins' }]);
  });
});
