import { describe, expect, it } from 'vitest';
import { type Field, createBytes, createChunk, createMapIndex } from '../testing/client-files.ts';
import { readChunks } from './chunks.ts';
import { findCorner, findMiddle, readTerrain } from './terrain.ts';
import { TILE_YARDS, findTileArea, isOverlapping, readTiles } from './tiles.ts';

/** One block of ground at 100 yards, with some fields of its header and its first heights. */
const createBlock = (header: readonly Field[], heights: readonly number[] = []): Buffer => {
  const place: readonly Field[] = [[0x68, 'float', 512], [0x6c, 'float', -256], [0x70, 'float', 100]];
  const offsets = createBytes(145 * 4, heights.map((height, index): Field => [index * 4, 'float', height]));
  return createChunk('MCNK', Buffer.concat([createBytes(128, [...place, ...header]), createChunk('MCVT', offsets)]));
};
const listHoles = (header: readonly Field[]): readonly number[] => [...(readTerrain(createBlock(header))[0]?.isHole ?? [])].flatMap((isHole, square) => (isHole ? [square] : []));

describe('readChunks', () => {
  it('reads the chunks inside a part of a file', () => {
    const file = Buffer.concat([createChunk('REVM', createBytes(4)), createChunk('KNCM', createBytes(2)), createChunk('KNCM', createBytes(3))]);
    expect(readChunks(file).get('KNCM')).toEqual([{ start: 20, length: 2 }, { start: 30, length: 3 }]);
    expect([...readChunks(file, 12, 22).keys()]).toEqual(['KNCM']);
  });
});

describe('readTiles', () => {
  it('lists the tiles that have a file', () => {
    const tile = { column: 33, row: 31, terrainId: 7, placementsId: 8, pictureId: 9 };
    expect(readTiles(createMapIndex([tile]))).toEqual([tile]);
    expect(() => readTiles(createChunk('MVER', createBytes(4)))).toThrow('lists no files');
  });

  it('counts tiles from the north-west', () => {
    const area = findTileArea({ column: 33, row: 31 });
    expect(area).toEqual({ north: TILE_YARDS, west: -TILE_YARDS, south: 0, east: -2 * TILE_YARDS });
    expect(isOverlapping(area, { south: 100, north: 200, east: -600, west: -530 })).toBe(true);
    expect(isOverlapping(area, { south: 100, north: 200, east: -500, west: -300 })).toBe(false);
  });
});

describe('readTerrain', () => {
  it('reads the place and the heights of a block', () => {
    const [block] = readTerrain(createBlock([], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
    expect(block).toMatchObject({ x: 512, y: -256, water: null });
    expect([findCorner(0, 1), findMiddle(0, 0), findCorner(1, 0)].map((index) => block?.heights[index])).toEqual([102, 110, 100]);
  });

  it('reads holes of one square and of four', () => {
    expect(listHoles([[0, 'long', 0x1_00_00], [0x15, 'byte', 0b10]])).toEqual([9]);
    expect(listHoles([[0x3c, 'short', 0b10_0000]])).toEqual([18, 19, 26, 27]);
    expect(listHoles([])).toEqual([]);
  });
});

describe('the water of a block', () => {
  const list: readonly Field[] = [[0, 'long', 100], [4, 'long', 1]];
  /** One layer over two squares of the second row, at 20 to 30 yards. */
  const layer: readonly Field[] = [[104, 'float', 20], [108, 'float', 30], [112, 'byte', 3], [113, 'byte', 1], [114, 'byte', 2], [115, 'byte', 1]];
  const readWater = (fields: readonly Field[]) => {
    const [block] = readTerrain(Buffer.concat([createChunk('MH2O', createBytes(200, [...list, ...layer, ...fields])), createBlock([])]));
    return [...(block?.water ?? [])].flatMap((height, square) => (Number.isNaN(height) ? [] : [[square, height]]));
  };

  it('is level without heights of its own', () => {
    expect(readWater([])).toEqual([[11, 30], [12, 30]]);
  });

  it('covers only the marked squares', () => {
    expect(readWater([[116, 'long', 140], [140, 'byte', 0b10]])).toEqual([[12, 30]]);
  });

  it('takes the middle of the four corners', () => {
    const corners = [20, 24, 28, 20, 24, 28].map((height, index): Field => [160 + index * 4, 'float', height]);
    expect(readWater([[120, 'long', 160], ...corners])).toEqual([[11, 22], [12, 26]]);
    expect(readWater([[120, 'long', 160], [102, 'short', 2], ...corners])).toEqual([[11, 30], [12, 30]]);
  });
});
