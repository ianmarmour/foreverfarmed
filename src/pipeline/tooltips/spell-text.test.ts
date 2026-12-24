import { describe, expect, it } from 'vitest';
import { createSampleGame } from './samples.ts';
import { createSpellText } from './spell-text.ts';

const strength = { level: 60, quality: 3, slot: 5 };

/** Fills in a text for one of the sample spells. */
const fillText = (text: string, { spellId = 101, language = 'en' } = {}): string => createSpellText(createSampleGame(language, { [spellId]: text }), spellId, strength);

const FILLED = [
  ['Restores $s1 health.', 'Restores 140 to 180 health.'],
  ['From $m1 up to $M1', 'From 140 up to 180'],
  ['For $d', 'For 15 sec'],
  ['Within $r yards', 'Within 30 yards'],
  ['$h% chance every $proccooldown sec', '5% chance every 45 sec'],
  ['${$m1*2+1}', '281'],
  ['${$m1/3}.1', '46.7'],
  ['$/10;s1 a second', '14 to 18 a second'],
  ['$*2;m1', '280'],
  ['$102x1 |4target:targets;', '3 targets'],
  ['$102x1 $ltarget:targets;', '3 targets'],
  ['$ghe:she; is $pl', 'he is 60'],
  ['$<bonus> more', '280 more'],
  ['$@spellname101 $@spellicon101: $@spelldesc103', 'Healing Potion : Teaches something.'],
  ['$?$pl>=40[old][young]', 'old'],
  ['$?$pl<40[young][old]', 'old'],
  ['$?s123[with a talent][without]', 'without'],
  ['$?!s123[without][with a talent]', 'without'],
  ['$?s1[a]?s2[b][neither]', 'neither'],
  ['$?s1[only with a talent] end', 'end'],
  ['Costs 5$', 'Costs 5$'],
];

describe('createSpellText', () => {
  it.each(FILLED)('fills in "%s"', (text, filled) => {
    expect(fillText(text)).toBe(filled);
  });

  it('shows a loss as a number without its sign', () => {
    expect(fillText('Slows by $s1%', { spellId: 102 })).toBe('Slows by 20%');
  });

  it('grows with the level of the item', () => {
    expect(fillText('$s2 every $t2 sec, $o2 in all', { spellId: 102 })).toBe('40 every 3 sec, 1,200 in all');
  });

  it('counts the bites of a meal', () => {
    expect(fillText('$o1 health over $d, every $t1', { spellId: 103 })).toBe('60 health over 26 sec, every 5');
  });

  it('finds the enchantment that a spell gives', () => {
    expect(fillText('$ec1 to items of level $ecim', { spellId: 104 })).toBe('8 to items of level 35');
  });

  it('writes a duration with decimals', () => {
    expect(fillText('$d', { spellId: 102 })).toBe('1.5 min');
  });

  it('uses the words of the language for a range', () => {
    expect(fillText('$s1', { language: 'de' })).toBe('140 bis 180');
  });

  it.each(['$s3 is not known', '$z1', '${$m1*', '${AP*2}', '$<missing>', '$?s1[open', '$?$pl>5[open', '$@spelldesc101'])('gives no text for "%s"', (text) => {
    expect(fillText(text)).toBe('');
  });
});
