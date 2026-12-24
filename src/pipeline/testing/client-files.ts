// Builds small files in the formats of the game client, for tests.

/** One number of a file: where it goes, and how it is stored. */
type Field = readonly [offset: number, kind: 'byte' | 'short' | 'long' | 'float', value: number];

/** Writes some numbers into an empty block of bytes. */
const createBytes = (length: number, fields: readonly Field[] = []): Buffer => {
  const bytes = Buffer.alloc(length);
  for (const [offset, kind, value] of fields) {
    if (kind === 'byte') bytes.writeUInt8(value, offset);
    else if (kind === 'short') bytes.writeUInt16LE(value, offset);
    else if (kind === 'long') bytes.writeUInt32LE(value, offset);
    else bytes.writeFloatLE(value, offset);
  }
  return bytes;
};

/** Puts a name and a length in front of some contents. */
const createChunk = (name: string, contents: Buffer): Buffer =>
  Buffer.concat([Buffer.from([...name].reverse().join(''), 'latin1'), createBytes(4, [[0, 'long', contents.length]]), contents]);

/** The files of one tile, for `createMapIndex`. */
interface TileFiles {
  readonly column: number;
  readonly row: number;
  readonly terrainId?: number;
  readonly placementsId?: number;
  readonly pictureId?: number;
}

/** Creates the index of a map with some tiles. */
const createMapIndex = (tiles: readonly TileFiles[]): Buffer =>
  createChunk(
    'MAID',
    createBytes(
      4096 * 32,
      tiles.flatMap(({ column, row, terrainId = 0, placementsId = 0, pictureId = 0 }): readonly Field[] => {
        const offset = (row * 64 + column) * 32;
        return [[offset, 'long', terrainId], [offset + 4, 'long', placementsId], [offset + 28, 'long', pictureId]];
      }),
    ),
  );

/** Creates the file of a room from its triangles, which are nine numbers each. */
const createRoom = (triangles: readonly (readonly number[])[], flags: readonly number[] = triangles.map(() => 0x08)): Buffer => {
  const points = triangles.flat();
  const mesh = Buffer.concat([
    createChunk('MOPY', createBytes(flags.length * 2, flags.flatMap((flag, index): readonly Field[] => [[index * 2, 'byte', flag], [index * 2 + 1, 'byte', 0xff]]))),
    createChunk('MOVI', createBytes(triangles.length * 6, Array.from({ length: triangles.length * 3 }, (_, index): Field => [index * 2, 'short', index]))),
    createChunk('MOVT', createBytes(points.length * 4, points.map((value, index): Field => [index * 4, 'float', value]))),
  ]);
  return createChunk('MOGP', Buffer.concat([createBytes(0x44, [[12, 'float', -5], [24, 'float', 5]]), mesh]));
};

export { createBytes, createChunk, createMapIndex, createRoom };
export type { Field };
