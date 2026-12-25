import { expect, it } from 'vitest';
import type { DungeonFloors } from '../../../../schema/dungeon-map.ts';
import { createFloorMesh } from './floor-mesh.ts';

const CORNERS_PER_QUAD = 6;
const NUMBERS_PER_CORNER = 4;

/** Squares of floor, with their heights in twentieths of a yard. */
const createFloors = (...squares: readonly (readonly [number, number, number])[]): DungeonFloors => ({
  lowestHeight: 10,
  squares: btoa(String.fromCharCode(...new Uint8Array(new Int16Array(squares.flat()).buffer))),
});
const listHeights = ({ corners }: { readonly corners: Float32Array }): readonly number[] =>
  [...corners].filter((_, index) => index % NUMBERS_PER_CORNER === 2).slice(0, CORNERS_PER_QUAD);

it('puts walls where a square has no neighbor', () => {
  const single = createFloorMesh(createFloors([1, 1, 0]), [4, 4], 10);
  const pair = createFloorMesh(createFloors([1, 1, 0], [2, 1, 0]), [4, 4], 10);

  expect(single.floorCount).toBe((1 + 4) * CORNERS_PER_QUAD);
  expect(pair.floorCount).toBe((2 + 6) * CORNERS_PER_QUAD);
  expect(pair.corners).toHaveLength((pair.floorCount + CORNERS_PER_QUAD) * NUMBERS_PER_CORNER);
  expect(pair.corners.slice(-NUMBERS_PER_CORNER)).toEqual(new Float32Array([0, 4, 1, 0.42]));
});

it('joins squares at the same height, and not those on another storey', () => {
  expect(listHeights(createFloorMesh(createFloors([1, 1, 0], [2, 1, 20]), [4, 4], 10))).toEqual([10, 10.5, 10.5, 10, 10.5, 10]);
  expect(listHeights(createFloorMesh(createFloors([1, 1, 0], [2, 1, 200]), [4, 4], 10))).toEqual([10, 10, 10, 10, 10, 10]);
});
