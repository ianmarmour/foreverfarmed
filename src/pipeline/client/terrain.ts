// The ground of a terrain tile (ADT): 16 by 16 blocks, each of 8 by 8 squares.
import { countTo } from '../requests/batch.ts';
import { type Chunk, findChunk, readChunks } from './chunks.ts';
import { TILE_YARDS } from './tiles.ts';

/** One block of ground. Its squares count from north to south, and from west to east in each row. */
interface TerrainBlock {
  /** Its north-west corner, in world yards. */
  readonly x: number;
  readonly y: number;
  /** 145 heights: a row of 9 corners, then a row of 8 middles, and so on. */
  readonly heights: Float32Array;
  /** Whether each of the 64 squares is a hole, such as the mouth of a cave, where a model has the ground. */
  readonly isHole: Uint8Array;
  /** The height of the water over each square, or NaN where there is none. Null for a block without water. */
  readonly water: Float32Array | null;
}

/** A layer of water over some squares of a block. */
interface WaterLayer {
  readonly column: number;
  readonly row: number;
  readonly width: number;
  readonly height: number;
  readonly highest: number;
  /** Where the bits are that say which squares it covers, or 0 when it covers all. */
  readonly bitsOffset: number;
  /** Where the height of each corner is, or 0 when the water is level. */
  readonly heightsOffset: number;
}

const SQUARES = 8;
/** Yards from one corner to the next. */
const SQUARE_YARDS = TILE_YARDS / 16 / SQUARES;
const HEIGHT_COUNT = 145;
/** Corners and middles together, from one row of corners to the next. */
const HEIGHTS_PER_ROW = 17;
const HEADER = 128;
const LAYER_BYTES = 24;
/** A layer in this format has no heights, only depths. */
const DEPTHS_ONLY = 2;
/** The bit of a block that has a bit for each square's hole. Others have one for each group of four squares. */
const HAS_FINE_HOLES = 0x1_00_00;

/** Finds the height of a corner in a block's heights. */
const findCorner = (row: number, column: number): number => row * HEIGHTS_PER_ROW + column;
/** Finds the height of a square's middle in a block's heights. */
const findMiddle = (row: number, column: number): number => row * HEIGHTS_PER_ROW + SQUARES + 1 + column;

const hasBit = (file: Buffer, offset: number, bit: number): boolean => (file.readUInt8(offset + (bit >> 3)) & (1 << (bit & 7))) !== 0;

const readHoles = (file: Buffer, start: number): Uint8Array => {
  const isFine = (file.readUInt32LE(start) & HAS_FINE_HOLES) !== 0;
  const findBit = (square: number): readonly [offset: number, bit: number] =>
    isFine ? [start + 0x14, square] : [start + 0x3c, (square >> 4) * 4 + ((square & 7) >> 1)];
  return Uint8Array.from(countTo(SQUARES ** 2), (square) => Number(hasBit(file, ...findBit(square))));
};

const readLayer = (file: Buffer, offset: number, base: number): WaterLayer => {
  const [bits, heights] = [file.readUInt32LE(offset + 16), file.readUInt32LE(offset + 20)];
  const [lowest, highest] = [file.readFloatLE(offset + 4), file.readFloatLE(offset + 8)];
  const isLevel = heights === 0 || file.readUInt16LE(offset + 2) === DEPTHS_ONLY || lowest === highest;
  return {
    column: file.readUInt8(offset + 12),
    row: file.readUInt8(offset + 13),
    width: file.readUInt8(offset + 14),
    height: file.readUInt8(offset + 15),
    highest,
    bitsOffset: bits && base + bits,
    heightsOffset: isLevel ? 0 : base + heights,
  };
};

/** The height of a layer over a square: the middle of its four corners. */
const findWaterHeight = (file: Buffer, { width, highest, heightsOffset }: WaterLayer, row: number, column: number): number => {
  if (heightsOffset === 0) return highest;
  const readCorner = (cornerRow: number, cornerColumn: number): number => file.readFloatLE(heightsOffset + (cornerRow * (width + 1) + cornerColumn) * 4);
  return (readCorner(row, column) + readCorner(row, column + 1) + readCorner(row + 1, column) + readCorner(row + 1, column + 1)) / 4;
};

/** Raises the water of a block to a layer, wherever the layer covers it. */
const addLayer = (water: Float32Array, file: Buffer, layer: WaterLayer): void => {
  for (const square of countTo(layer.width * layer.height)) {
    if (layer.bitsOffset > 0 && !hasBit(file, layer.bitsOffset, square)) continue;
    const row = Math.floor(square / layer.width);
    const column = square % layer.width;
    const index = (layer.row + row) * SQUARES + layer.column + column;
    const height = findWaterHeight(file, layer, row, column);
    if (index < water.length && !(height <= (water[index] ?? 0))) water[index] = height;
  }
};

const readWater = (file: Buffer, { start }: Chunk, block: number): Float32Array | null => {
  const offset = start + block * 12;
  const [firstLayer, layerCount] = [file.readUInt32LE(offset), file.readUInt32LE(offset + 4)];
  if (firstLayer === 0 || layerCount === 0) return null;
  const water = new Float32Array(SQUARES ** 2).fill(Number.NaN);
  for (const layer of countTo(layerCount)) addLayer(water, file, readLayer(file, start + firstLayer + layer * LAYER_BYTES, start));
  return water;
};

const readHeights = (file: Buffer, { start, length }: Chunk): Float32Array => {
  const offsets = findChunk(readChunks(file, start + HEADER, start + length), 'MCVT');
  const base = file.readFloatLE(start + 0x70);
  return Float32Array.from(countTo(HEIGHT_COUNT), (index) => (offsets ? base + file.readFloatLE(offsets.start + index * 4) : 0));
};

/** Reads every block of a tile. */
const readTerrain = (file: Buffer): readonly TerrainBlock[] => {
  const chunks = readChunks(file);
  const water = findChunk(chunks, 'MH2O');
  return (chunks.get('MCNK') ?? []).map((chunk, block) => ({
    x: file.readFloatLE(chunk.start + 0x68),
    y: file.readFloatLE(chunk.start + 0x6c),
    heights: readHeights(file, chunk),
    isHole: readHoles(file, chunk.start),
    water: water && readWater(file, water, block),
  }));
};

export { SQUARES, SQUARE_YARDS, findCorner, findMiddle, readTerrain };
export type { TerrainBlock };
