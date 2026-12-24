// Builds small models, maps, and pictures in the formats of the game client, for tests.
import type { ClientFiles } from '../client/client-files.ts';
import type { Box } from '../client/models.ts';
import { TILE_YARDS } from '../client/tiles.ts';
import type { Row } from '../table.ts';
import { type Field, createBytes, createChunk } from './client-files.ts';

/** Where a model stands, for `createPlacements`. */
interface Placement {
  readonly id: number;
  readonly fileId: number;
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  /** Yards from its place to each side of the box around it. */
  readonly reach?: number;
}

/** A room, for `createModel`. */
interface RoomFile {
  readonly fileId: number;
  readonly box: Box;
  readonly isOutdoor?: boolean;
}

/** Everything that a client has. */
interface ClientContents {
  readonly files: Readonly<Record<number, Buffer>>;
  /** The rows of each table. */
  readonly tables?: Readonly<Record<string, readonly Row[]>>;
  /** The file of the index of every map. */
  readonly mapIndexId?: number;
}

/** The world counts from the middle, and the files count from the corner. */
const CORNER = 32 * TILE_YARDS;
const PLACEMENT_BYTES = 64;
const ROOM_BYTES = 32;

/** Creates a list of models that aren't turned. */
const createPlacements = (placements: readonly Placement[]): Buffer => {
  const fields = placements.flatMap(({ id, fileId, x = 0, y = 0, z = 0, reach = 0 }, index): readonly Field[] => {
    const offset = index * PLACEMENT_BYTES;
    return [
      [offset, 'long', fileId],
      [offset + 4, 'long', id],
      [offset + 8, 'float', CORNER - y],
      [offset + 12, 'float', z],
      [offset + 16, 'float', CORNER - x],
      [offset + 24, 'float', -180],
      [offset + 32, 'float', CORNER - y - reach],
      [offset + 36, 'float', z - reach],
      [offset + 40, 'float', CORNER - x - reach],
      [offset + 44, 'float', CORNER - y + reach],
      [offset + 48, 'float', z + reach],
      [offset + 52, 'float', CORNER - x + reach],
      [offset + 56, 'short', 0x8],
    ];
  });
  return createChunk('MODF', createBytes(placements.length * PLACEMENT_BYTES, fields));
};

const createModel = (id: number, rooms: readonly RoomFile[]): Buffer => {
  const boxes = rooms.flatMap(({ box, isOutdoor }, room): readonly Field[] => {
    const numbers = [box.south, box.east, box.bottom, box.north, box.west, box.top];
    return [[room * ROOM_BYTES, 'long', isOutdoor ? 0x8 : 0], ...numbers.map((value, index): Field => [room * ROOM_BYTES + 4 + index * 4, 'float', value])];
  });
  return Buffer.concat([
    createChunk('MOHD', createBytes(64, [[4, 'long', rooms.length], [32, 'long', id]])),
    createChunk('MOGI', createBytes(rooms.length * ROOM_BYTES, boxes)),
    createChunk('GFID', createBytes(rooms.length * 4, rooms.map(({ fileId }, index): Field => [index * 4, 'long', fileId]))),
  ]);
};

/** Creates a block of ground with a corner at some place, with some fields of its header and its first heights. */
const createTerrain = ([x, y, z]: readonly [x: number, y: number, z: number], header: readonly Field[] = [], heights: readonly number[] = []): Buffer => {
  const place: readonly Field[] = [[0x68, 'float', x], [0x6c, 'float', y], [0x70, 'float', z]];
  const offsets = createBytes(145 * 4, heights.map((height, index): Field => [index * 4, 'float', height]));
  return createChunk('MCNK', Buffer.concat([createBytes(128, [...place, ...header]), createChunk('MCVT', offsets)]));
};

/** Creates a square picture of one color. */
const createTexture = (size: number, [red, green, blue]: readonly [red: number, green: number, blue: number]): Buffer => {
  const [paletteStart, paletteBytes] = [148, 1024];
  const header: readonly Field[] = [[8, 'byte', 1], [12, 'long', size], [16, 'long', size], [20, 'long', paletteStart + paletteBytes], [84, 'long', size ** 2]];
  const palette: readonly Field[] = [[paletteStart, 'byte', blue], [paletteStart + 1, 'byte', green], [paletteStart + 2, 'byte', red]];
  const bytes = createBytes(paletteStart + paletteBytes + size ** 2, [...header, ...palette]);
  bytes.write('BLP2', 'latin1');
  return bytes;
};

const createClient = ({ files, tables = {}, mapIndexId = 0 }: ClientContents): ClientFiles => ({
  build: '1.60.1.9',
  readFile: (fileId) => {
    const file = files[fileId];
    return file ? Promise.resolve(file) : Promise.reject(new Error(`There is no file ${fileId}.`));
  },
  hashFile: (fileId) => Promise.resolve(String(fileId)),
  findRows: (table, column, value) => Promise.resolve((tables[table] ?? []).filter((row) => Number(row[column]) === value)),
  findMapIndex: () => mapIndexId,
});

export { createClient, createModel, createPlacements, createTerrain, createTexture };
