import { describe, expect, it } from 'vitest';
import { type GameVersion, applyDirectives } from './directives.ts';

const FOREVER: GameVersion = { phase: 'FOREVER', patch: [1, 60, 1, 71346], tags: new Set(['ANYCLASSIC', 'FOREVER', 'CLASSIC']) };

/** Puts `yes` under a condition and `no` under its opposite, and says which one stays. */
const check = (condition: string): string => applyDirectives(`-- #if ${condition}\nyes\n-- #else\nno\n-- #endif\nend`, FOREVER).replaceAll(/\s+/g, ' ').trim();

describe('applyDirectives', () => {
  it('leaves a text without directives alone', () => {
    expect(applyDirectives('one\n\n  two  \n', FOREVER)).toBe('one\n\n  two  \n');
  });

  it.each(['FOREVER', 'ANYCLASSIC', 'NOT TBC', 'BEFORE TBC', 'AFTER CLASSIC', 'AFTER 1.60.1', 'BEFORE 2.5.1', 'NOT AFTER 1.61.0', 'AFTER 1'])('keeps the part for %s', (condition) => {
    expect(check(condition)).toBe('yes end');
  });

  it.each(['TBC', 'NOT FOREVER', 'AFTER TBC', 'BEFORE CLASSIC', 'AFTER 11.0.5', 'SOMETHING', 'AFTER'])('leaves out the part for %s', (condition) => {
    expect(check(condition)).toBe('no end');
  });

  it('keeps the first branch that applies', () => {
    const text = '-- #if TBC\none\n-- #elseif FOREVER\ntwo\n-- #elseif CLASSIC\nthree\n-- #else\nfour\n-- #endif';
    expect(applyDirectives(text, FOREVER).trim()).toBe('two');
  });

  it('leaves out what is inside a part that is left out', () => {
    const text = 'a\n-- #if TBC\nb\n-- #if FOREVER\nc\n-- #else\nd\n-- #endif\ne\n-- #endif\nf';
    expect(applyDirectives(text, FOREVER).split(/\s+/)).toEqual(['a', 'f']);
  });

  it('ignores an end without a start', () => {
    expect(applyDirectives('a\n-- #endif\nb', FOREVER)).toBe('a\nb');
  });
});
