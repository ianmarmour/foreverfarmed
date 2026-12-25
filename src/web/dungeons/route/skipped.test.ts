import { expect, it } from 'vitest';
import { createPoint, createStraightRoute } from '../../../../tst/samples.ts';
import type { SkippedDots } from './route.ts';
import { findSkippedPart } from './skipped.ts';

const createPack = (east: number, south: number, height = 0): SkippedDots => ({ dots: [{ point: createPoint(east, south, height), isBoss: false, name: 'Rat' }], text: 'Rat' });
const route = createStraightRoute({ partStarts: [0, 6] });

it.each([
  ['beside the first part', createPack(20, 15), 0],
  ['beside the second part', createPack(90, 15), 1],
  ['on a floor above the way', createPack(20, 5, 30), null],
  ['on a floor that the way never comes near', createPack(20, 80, 30), 0],
  ['without a place', { dots: [], text: '' }, null],
])('finds the part of a pack %s', (_, pack, part) => expect(findSkippedPart(route, pack)).toBe(part));
