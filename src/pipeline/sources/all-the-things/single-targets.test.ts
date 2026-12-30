import { describe, expect, it } from 'vitest';
import { findSingleTargets } from './single-targets.ts';

const createObjective = (comment: string, body: string): string => `\t\tobjective(1, {\t-- ${comment}\n\t\t\t${body}\n\t\t}),\n`;

const SCALEBEARD = createObjective('0/1 Prismatic Shell', 'provider = { "i", 23250 },\t-- Prismatic Shell\n\t\t\tcr = 244188,\t-- Scalebeard');

describe('findSingleTargets', () => {
  it('finds the mob that has the item, and the one that has to die', () => {
    expect(findSingleTargets([SCALEBEARD, createObjective('0/1 Lord Tomas slain', 'provider = { "n", 266216 },\t-- Lord Tomas')])).toEqual(new Set([244188, 266216]));
  });

  it('leaves out a mob that any quest asks for more of', () => {
    expect(findSingleTargets([SCALEBEARD, createObjective('0/8 Turtle Meat', 'cr = 244188,\t-- Scalebeard')])).toEqual(new Set());
  });

  it('leaves out an objective that several mobs will do for', () => {
    expect(findSingleTargets([createObjective('0/1 Imp Ear', 'crs = {\n\t\t\t\t11,\t-- Imp\n\t\t\t\t12,\t-- Fel Imp\n\t\t\t},')])).toEqual(new Set());
  });
});
