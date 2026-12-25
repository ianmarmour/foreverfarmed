import { describe, expect, it } from 'vitest';
import { createMapIndex, createRoom } from '../../testing/client-files.ts';
import { createClient, createModel, createPlacements, createTerrain } from '../../testing/client-models.ts';
import { TEST_BOX, createArea } from '../../testing/dungeon.ts';
import { readDungeonFiles, readSolids } from './solids.ts';

const [INDEX, MODEL, ROOM, GROUND, LIST, OTHER_LIST] = [1, 2, 3, 4, 5, 6];
const TRIANGLE = [0, 0, 0, 10, 0, 0, 0, 10, 0];
const AREA = createArea(-50, -50, 50, 50);
const files = {
  [MODEL]: createModel(77, [{ fileId: ROOM, box: TEST_BOX }]),
  [ROOM]: createRoom([TRIANGLE]),
  [GROUND]: createTerrain([20, 20, 5], [[0x3c, 'short', 0b1]]),
  [LIST]: createPlacements([{ id: 1, fileId: MODEL, x: 7 }]),
  [OTHER_LIST]: createPlacements([{ id: 1, fileId: MODEL, x: 7 }, { id: 2, fileId: MODEL, x: 8 }]),
};

describe('readDungeonFiles', () => {
  it('lists the tiles of an area, and each of their models once', async () => {
    const index = createMapIndex([{ column: 31, row: 31, terrainId: GROUND, placementsId: LIST }, { column: 32, row: 32, placementsId: OTHER_LIST }, { column: 40, row: 40, terrainId: 9 }]);
    const { whole, tiles, models } = await readDungeonFiles(createClient({ files: { ...files, [INDEX]: index }, mapIndexId: INDEX }), 36, AREA);
    expect([whole, tiles.map(({ column }) => column), models.map(({ id }) => id)]).toEqual([null, [31, 32], [1, 2]]);
  });
});

describe('readSolids', () => {
  it('reads a dungeon that is one model', async () => {
    const client = createClient({ files: { ...files, [INDEX]: createPlacements([{ id: 1, fileId: MODEL }]) }, mapIndexId: INDEX });
    const solids = await readSolids(client, 36, AREA);
    expect(solids.map((triangles) => [...triangles].map(Math.round))).toEqual([TRIANGLE]);
  });

  it('reads terrain with its holes, and the models on it', async () => {
    const index = createMapIndex([{ column: 31, row: 31, terrainId: GROUND, placementsId: LIST }]);
    const [ground, model] = await readSolids(createClient({ files: { ...files, [INDEX]: index }, mapIndexId: INDEX }), 36, AREA);
    expect(ground).toHaveLength((64 - 4) * 4 * 9);
    expect([Math.max(...(ground ?? []).filter((_, position) => position % 3 === 0)), ground?.[2]]).toEqual([20, 5]);
    expect([...(model ?? [])].map(Math.round)).toEqual([7, 0, 0, 17, 0, 0, 7, 10, 0]);
  });
});
