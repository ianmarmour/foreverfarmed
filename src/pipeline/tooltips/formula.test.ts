import { describe, expect, it } from 'vitest';
import { calculateFormula } from './formula.ts';

describe('calculateFormula', () => {
  it.each([
    ['2 + 3 * 4', 14],
    ['(2 + 3) * 4', 20],
    ['10 - 4 - 3', 3],
    ['12 / 4 / 3', 1],
    ['-5 + 2', -3],
    ['2*-3', -6],
    ['.5*4', 2],
    ['$max(3, 7) + min(3, 7)', 10],
    ['floor(2.7) + ceil(2.2) + abs(-1)', 6],
    ['$cond($gt(60, 20), 5, 9)', 5],
    ['$cond($lte(60, 20), 5, 9)', 9],
    ['gte(2,2) + lt(1,2) + eq(3,3)', 3],
    ['(4 + 1', 5],
  ])('calculates %s', (formula, value) => {
    expect(calculateFormula(formula)).toBe(value);
  });

  it.each(['', 'AP * 2', '3 +'])('gives no number for "%s"', (formula) => {
    expect(calculateFormula(formula)).toBeNaN();
  });
});
