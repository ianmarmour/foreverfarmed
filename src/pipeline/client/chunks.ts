// The files of the game client are lists of chunks. Each has a name of four letters, stored backwards, its length, and its
// contents.

/** Where the contents of a chunk are in its file. */
interface Chunk {
  readonly start: number;
  readonly length: number;
}

/** The chunks of a file in order, by name. */
type Chunks = ReadonlyMap<string, readonly Chunk[]>;

const HEADER = 8;

const readName = (file: Buffer, offset: number): string => [...file.toString('latin1', offset, offset + 4)].reverse().join('');

/** Reads the chunks of a file, or of a part of it that has chunks of its own. */
const readChunks = (file: Buffer, start = 0, end = file.length): Chunks => {
  const chunks = new Map<string, Chunk[]>();
  let offset = start;
  while (offset + HEADER <= end) {
    const name = readName(file, offset);
    const chunk = { start: offset + HEADER, length: file.readUInt32LE(offset + 4) };
    const known = chunks.get(name);
    if (known) known.push(chunk);
    else chunks.set(name, [chunk]);
    offset = chunk.start + chunk.length;
  }
  return chunks;
};

const findChunk = (chunks: Chunks, name: string): Chunk | null => chunks.get(name)?.[0] ?? null;

export { findChunk, readChunks };
export type { Chunk, Chunks };
