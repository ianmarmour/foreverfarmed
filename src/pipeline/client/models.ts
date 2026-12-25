// The models of the game's buildings, caves, mines, and bridges (WMO). A model has rooms, each in a file of its own. A
// terrain tile lists where models stand on it, and some dungeons are one big model.
import { countTo } from '../requests/batch.ts';
import { type Chunk, type Chunks, findChunk, readChunks } from './chunks.ts';
import { type Area, TILE_YARDS } from './tiles.ts';

/** An area between two heights. */
interface Box extends Area {
  readonly bottom: number;
  readonly top: number;
}

/** A model that stands somewhere in the world. */
interface PlacedModel {
  /** A model that reaches over several tiles is on the list of each, with the same ID. */
  readonly id: number;
  readonly fileId: number;
  /** Where its own middle is, in world yards. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** How far it turns to the left, in radians. */
  readonly turn: number;
  readonly scale: number;
  readonly box: Box;
}

/** A room as the model's own file describes it, in the model's own yards. */
interface Room {
  readonly box: Box;
  readonly isOutdoor: boolean;
}

/** The main file of a model. */
interface Model {
  /** The model's ID in the client's tables. */
  readonly id: number;
  readonly rooms: readonly Room[];
  readonly roomFileIds: readonly number[];
}

/** The world counts from the middle, and the files count from the corner. */
const CORNER = 32 * TILE_YARDS;
const HALF_TURN = 180;
const NO_BOX: Box = { south: 0, east: 0, north: 0, west: 0, bottom: 0, top: 0 };

const PLACEMENT_BYTES = 64;
/** The bit of a placement that names its model by file ID. */
const HAS_FILE_ID = 0x8;
const FULL_SCALE = 1024;

const ROOM_BYTES = 32;
const IS_OUTDOOR = 0x8;
/** A room's file starts with a header of this many bytes, and has more chunks behind it. */
const ROOM_HEADER = 0x44;

/** The bit of a triangle that is only for show. */
const IS_DETAIL = 0x04;
/** The bit of a triangle that stops a character, even when nothing is drawn. */
const IS_SOLID = 0x08;

const toRadians = (degrees: number): number => (degrees * Math.PI) / HALF_TURN;

/** Reads six numbers: the least x, y, and z, and then the greatest. */
const readBox = (file: Buffer, offset: number): Box => {
  const readAt = (index: number): number => file.readFloatLE(offset + index * 4);
  return { south: readAt(0), east: readAt(1), bottom: readAt(2), north: readAt(3), west: readAt(4), top: readAt(5) };
};

const readPlacement = (file: Buffer, offset: number): PlacedModel => {
  const readAt = (position: number): number => file.readFloatLE(offset + position);
  const [first, second] = [CORNER - readAt(40), CORNER - readAt(52)];
  const [third, fourth] = [CORNER - readAt(32), CORNER - readAt(44)];
  return {
    id: file.readUInt32LE(offset + 4),
    fileId: file.readUInt32LE(offset),
    x: CORNER - readAt(16),
    y: CORNER - readAt(8),
    z: readAt(12),
    turn: toRadians(readAt(24) + HALF_TURN),
    scale: (file.readUInt16LE(offset + 62) || FULL_SCALE) / FULL_SCALE,
    box: {
      south: Math.min(first, second),
      north: Math.max(first, second),
      east: Math.min(third, fourth),
      west: Math.max(third, fourth),
      bottom: Math.min(readAt(36), readAt(48)),
      top: Math.max(readAt(36), readAt(48)),
    },
  };
};

/** Reads where models stand on a tile. */
const readPlacedModels = (file: Buffer): readonly PlacedModel[] => {
  const list = findChunk(readChunks(file), 'MODF');
  if (!list) return [];
  return countTo(Math.floor(list.length / PLACEMENT_BYTES))
    .map((index) => list.start + index * PLACEMENT_BYTES)
    .filter((offset) => (file.readUInt16LE(offset + 56) & HAS_FILE_ID) !== 0)
    .map((offset) => readPlacement(file, offset));
};

/** Reads the one model that a map without terrain is, or returns null for a map with terrain. */
const readWholeModel = (index: Buffer): PlacedModel | null => {
  const list = findChunk(readChunks(index), 'MODF');
  if (!list || list.length < PLACEMENT_BYTES) return null;
  const turn = toRadians(index.readFloatLE(list.start + 24) + HALF_TURN);
  return { id: 0, fileId: index.readUInt32LE(list.start), x: 0, y: 0, z: 0, turn, scale: 1, box: NO_BOX };
};

const readModel = (file: Buffer): Model => {
  const chunks = readChunks(file);
  const [header, rooms, files] = [findChunk(chunks, 'MOHD'), findChunk(chunks, 'MOGI'), findChunk(chunks, 'GFID')];
  if (!header) return { id: 0, rooms: [], roomFileIds: [] };
  const fileCount = files ? Math.min(file.readUInt32LE(header.start + 4), Math.ceil(files.length / 4)) : 0;
  return {
    id: rooms ? file.readUInt32LE(header.start + 32) : 0,
    rooms: countTo(rooms ? Math.floor(rooms.length / ROOM_BYTES) : 0).map((index) => {
      const offset = (rooms?.start ?? 0) + index * ROOM_BYTES;
      return { box: readBox(file, offset + 4), isOutdoor: (file.readUInt32LE(offset) & IS_OUTDOOR) !== 0 };
    }),
    roomFileIds: countTo(fileCount)
      .map((index) => file.readUInt32LE((files?.start ?? 0) + index * 4))
      .filter((fileId) => fileId > 0),
  };
};

/** Reads a room's box from the room's own file. */
const readRoomBox = (file: Buffer): Box => {
  const room = findChunk(readChunks(file), 'MOGP');
  return room ? readBox(file, room.start + 12) : NO_BOX;
};

/** The parts of a room's file that its walls and floors are made of. */
interface Mesh {
  /** The flags and the material of each triangle. */
  readonly triangles: Chunk;
  /** The three corners of each triangle. */
  readonly corners: Chunk;
  readonly points: Chunk;
  /** Newer files have wider fields for the flags and the material. */
  readonly isWide: boolean;
}

const findMesh = (chunks: Chunks): Mesh | null => {
  const wide = findChunk(chunks, 'MPY2');
  const [triangles, corners, points] = [wide ?? findChunk(chunks, 'MOPY'), findChunk(chunks, 'MOVI'), findChunk(chunks, 'MOVT')];
  return triangles && corners && points ? { triangles, corners, points, isWide: wide !== null } : null;
};

/** Whether a character bumps into a triangle. */
const isSolid = (file: Buffer, { triangles, isWide }: Mesh, triangle: number): boolean => {
  const offset = triangles.start + triangle * (isWide ? 4 : 2);
  const flags = isWide ? file.readUInt16LE(offset) : file.readUInt8(offset);
  const hasMaterial = isWide ? file.readUInt16LE(offset + 2) !== 0xffff : file.readUInt8(offset + 1) !== 0xff;
  return (flags & IS_DETAIL) === 0 && ((flags & IS_SOLID) !== 0 || hasMaterial);
};

/** Reads a room's solid triangles: nine numbers for each, which are the x, y, and z of its corners in the model's own yards. */
const readRoomTriangles = (file: Buffer): Float32Array => {
  const room = findChunk(readChunks(file), 'MOGP');
  const mesh = room && findMesh(readChunks(file, room.start + ROOM_HEADER, room.start + room.length));
  if (!mesh) return new Float32Array(0);
  const { triangles, corners, points, isWide } = mesh;
  const solid = countTo(Math.ceil(Math.min(corners.length / 6, triangles.length / (isWide ? 4 : 2)))).filter((triangle) => isSolid(file, mesh, triangle));
  const numbers = new Float32Array(solid.length * 9);
  for (const [index, triangle] of solid.entries()) {
    for (const corner of [0, 1, 2]) {
      const point = points.start + file.readUInt16LE(corners.start + (triangle * 3 + corner) * 2) * 12;
      for (const axis of [0, 1, 2]) numbers[index * 9 + corner * 3 + axis] = file.readFloatLE(point + axis * 4);
    }
  }
  return numbers;
};

/** Moves a model's triangles to where it stands in the world. */
const placeTriangles = (triangles: Float32Array, { x, y, z, turn, scale }: Omit<PlacedModel, 'box'>): Float32Array => {
  const [cosine, sine] = [Math.cos(turn), Math.sin(turn)];
  const placed = new Float32Array(triangles.length);
  for (let index = 0; index < triangles.length; index += 3) {
    const [north, west] = [(triangles[index] ?? 0) * scale, (triangles[index + 1] ?? 0) * scale];
    placed[index] = x + cosine * north - sine * west;
    placed[index + 1] = y + sine * north + cosine * west;
    placed[index + 2] = z + (triangles[index + 2] ?? 0) * scale;
  }
  return placed;
};

export { placeTriangles, readModel, readPlacedModels, readRoomBox, readRoomTriangles, readWholeModel };
export type { Box, Model, PlacedModel, Room };
