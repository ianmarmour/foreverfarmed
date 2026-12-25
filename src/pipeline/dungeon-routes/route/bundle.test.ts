import { describe, expect, it } from 'vitest';
import { countTo } from '../../requests/batch.ts';
import type { Place } from '../../dungeons/places/spawn-file.ts';
import { TEST_BOX, createArea, createFloor, createWall } from '../../testing/dungeon.ts';
import { bundleLine, measureWalked } from './bundle.ts';
import { createFloorGrid } from '../floors/floor-grid.ts';
import { findFloor } from '../floors/floor-search.ts';

/** Goes 40 yards north, 6 yards west, and back south. */
const LINE: readonly Place[] = [
  ...countTo(80).map((step) => ({ x: 5 + step / 2, y: 10, z: 0 })),
  ...countTo(12).map((step) => ({ x: 45, y: 10 + step / 2, z: 0 })),
  ...countTo(80).map((step) => ({ x: 45 - step / 2, y: 16, z: 0 })),
];
const FLOOR = createFloor(createArea(0, 0, 60, 30));

const bundleInRoom = (solids: readonly Float32Array[]): readonly Place[] => {
  const grid = createFloorGrid(solids, TEST_BOX);
  return bundleLine(grid, LINE.map((place) => findFloor(grid, place, 1) ?? -1), LINE, new Set([0, LINE.length - 1]));
};

/** The yards between the two sides of a line, 25 yards north of the middle of the world. */
const measureGap = (line: readonly Place[]): number => Math.abs((line[40]?.y ?? 0) - (line[131]?.y ?? 0));

describe('measureWalked', () => {
  it('adds up the yards', () => {
    expect(measureWalked([{ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 }, { x: 3, y: 4, z: 9 }, { x: 3, y: 0, z: 0 }])).toEqual([0, 5, 5, 9]);
  });
});

describe('bundleLine', () => {
  it('draws a way and its way back as one line, and keeps its ends', () => {
    const line = bundleInRoom([FLOOR]);
    expect(measureGap(line)).toBeLessThan(0.5);
    expect([line[0], line.at(-1)]).toEqual([LINE[0], LINE.at(-1)]);
  });

  it('keeps both lines when a wall is between them', () => {
    expect(measureGap(bundleInRoom([FLOOR, createWall([0, 13.1], [44, 13.1])]))).toBeCloseTo(6);
  });
});
