import { describe, expect, it } from 'vitest';
import type { Box } from '../../client/models.ts';
import { createMapIndex, createRoom } from '../../testing/client-files.ts';
import { createClient, createModel, createPlacements, createTexture } from '../../testing/client-models.ts';
import { TEST_BOX, createArea } from '../../testing/dungeon.ts';
import { drawMap } from './map-picture.ts';

const [INDEX, MODEL, LOWER, UPPER, FIRST, SECOND, LIST] = [1, 2, 3, 4, 5, 6, 7];
const [RED, GREEN, BLACK] = [[200, 0, 0], [0, 200, 0], [0, 0, 0]] as const;
const AREA = createArea(0, 0, 20, 20);
const ROOM_FILE = createRoom([[0, 0, 0, 1, 0, 0, 0, 1, 0]]);

/** A room of 10 by 20 yards, whose picture is on this many yards from the south. */
const createBox = (south: number, bottom: number): Box => ({ ...TEST_BOX, south, north: south + 10, east: 0, west: 20, bottom });
const createRow = (room: number, pictureId: number) => ({ WMOID: '77', GroupNum: String(room), BlockX: '0', BlockY: '0', FileDataID: String(pictureId) });

/** Draws a map, and gives the colors at some places, in yards north and west of the middle of the world. */
const drawColors = async (contents: Parameters<typeof createClient>[0], places: readonly (readonly [x: number, y: number])[], isUsed: (box: Box) => boolean = () => true) => {
  const { image, pieceCount } = await drawMap(createClient({ ...contents, mapIndexId: INDEX }), 36, AREA, isUsed);
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const scale = info.width / 20;
  const colors = places.map(([x, y]) => {
    const start = (Math.floor((20 - x) * scale) * info.width + Math.floor((20 - y) * scale)) * 4;
    return [...data.subarray(start, start + 4)];
  });
  return { colors, pieceCount, width: info.width };
};

describe('drawMap with rooms', () => {
  const files = {
    [INDEX]: createPlacements([{ id: 1, fileId: MODEL }]),
    [MODEL]: createModel(77, [{ fileId: LOWER, box: createBox(-5, 0) }, { fileId: UPPER, box: createBox(0, 10) }]),
    [LOWER]: ROOM_FILE,
    [UPPER]: ROOM_FILE,
    [FIRST]: createTexture(16, RED),
    [SECOND]: createTexture(16, GREEN),
  };
  const WMOMinimapTexture = [createRow(1, SECOND), createRow(0, FIRST), createRow(9, FIRST)];

  it('draws the higher room over the lower one', async () => {
    const { colors, pieceCount, width } = await drawColors({ files, tables: { WMOMinimapTexture } }, [[1, 4], [6, 4], [15, 15]]);
    expect([pieceCount, width]).toEqual([2, 40]);
    expect(colors).toEqual([[...GREEN, 255], [...GREEN, 255], [0, 0, 0, 0]]);
  });

  it('leaves out rooms that nobody walks through', async () => {
    const { colors } = await drawColors({ files, tables: { WMOMinimapTexture } }, [[1, 4], [6, 4]], ({ bottom }) => bottom < 5);
    expect(colors).toEqual([[...RED, 255], [0, 0, 0, 0]]);
  });

  it('turns a model whose rooms are saved the other way around', async () => {
    const turned = { ...files, [MODEL]: createModel(77, [{ fileId: LOWER, box: { ...createBox(-20, 0), east: -20, west: 0 } }]) };
    const { colors } = await drawColors({ files: turned, tables: { WMOMinimapTexture } }, [[15, 15], [4, 4]]);
    expect(colors).toEqual([[...RED, 255], [0, 0, 0, 0]]);
  });
});

describe('drawMap with terrain', () => {
  const createFiles = (color: readonly [number, number, number]) => ({
    [INDEX]: createMapIndex([{ column: 31, row: 31, terrainId: 9, placementsId: LIST, pictureId: FIRST }]),
    [LIST]: createPlacements([]),
    [FIRST]: createTexture(16, color),
  });

  it('draws the ground', async () => {
    const { colors, pieceCount, width } = await drawColors({ files: createFiles(RED) }, [[10, 10]]);
    expect([pieceCount, width, colors]).toEqual([1, 19, [[...RED, 255]]]);
  });

  it('is see-through where there is no ground, and without a picture', async () => {
    expect((await drawColors({ files: createFiles([112, 113, 112]) }, [[10, 10]])).colors).toEqual([[0, 0, 0, 0]]);
    expect((await drawColors({ files: createFiles(BLACK) }, [[10, 10]])).colors).toEqual([[0, 0, 0, 0]]);
  });
});
