import { describe, expect, it } from 'vitest';
import { type Field, createBytes, createChunk, createRoom } from '../testing/client-files.ts';
import { placeTriangles, readModel, readPlacedModels, readRoomBox, readRoomTriangles, readWholeModel } from './models.ts';
import { TILE_YARDS } from './tiles.ts';

const CORNER = 32 * TILE_YARDS;
const FIRST = [0, 0, 0, 1, 0, 0, 0, 1, 0];
const SECOND = [0, 0, 5, 1, 0, 5, 0, 1, 5];

/** A model at 100 yards north, 50 yards west, and 7 yards up, turned by a quarter. */
const placement: readonly Field[] = [
  [0, 'long', 1234],
  [4, 'long', 77],
  [8, 'float', CORNER - 50],
  [12, 'float', 7],
  [16, 'float', CORNER - 100],
  [24, 'float', -90],
  [32, 'float', CORNER - 60],
  [36, 'float', 5],
  [40, 'float', CORNER - 110],
  [44, 'float', CORNER - 40],
  [48, 'float', 15],
  [52, 'float', CORNER - 90],
  [56, 'short', 0x8],
  [62, 'short', 2048],
];

/** Rounds every number, as a file has room for only seven digits. */
const roundAll = (numbers: object): object => Object.fromEntries(Object.entries(numbers).map(([name, value]) => [name, Math.round(Number(value))]));

describe('readPlacedModels', () => {
  it('reads the place, the turn, and the size', () => {
    const [model] = readPlacedModels(createChunk('MODF', createBytes(64, placement)));
    expect(roundAll({ ...model, box: 0 })).toEqual({ id: 77, fileId: 1234, x: 100, y: 50, z: 7, turn: 2, scale: 2, box: 0 });
    expect(model?.turn).toBeCloseTo(Math.PI / 2);
    expect(roundAll(model?.box ?? {})).toEqual({ south: 90, north: 110, east: 40, west: 60, bottom: 5, top: 15 });
  });

  it('skips a model that is named by a path', () => {
    expect(readPlacedModels(createChunk('MODF', createBytes(64, [...placement, [56, 'short', 0]])))).toEqual([]);
    expect(readPlacedModels(createChunk('MVER', createBytes(4)))).toEqual([]);
  });
});

describe('readWholeModel', () => {
  it('stands in the middle of its map', () => {
    expect(readWholeModel(createChunk('MODF', createBytes(64, placement)))).toMatchObject({ fileId: 1234, x: 0, y: 0, z: 0, scale: 1 });
    expect(readWholeModel(createChunk('MODF', createBytes(0)))).toBeNull();
  });
});

describe('readModel', () => {
  it('lists the rooms and their files', () => {
    const header = createChunk('MOHD', createBytes(64, [[4, 'long', 2], [32, 'long', 52]]));
    const box = [1, 2, 3, 4, 5, 6].map((value, index): Field => [4 + index * 4, 'float', value]);
    const rooms = createChunk('MOGI', createBytes(64, [[0, 'long', 0x8], ...box]));
    const files = createChunk('GFID', createBytes(12, [[0, 'long', 900], [8, 'long', 902]]));
    const model = readModel(Buffer.concat([header, rooms, files]));
    expect(model).toMatchObject({ id: 52, roomFileIds: [900] });
    expect(model.rooms.map(({ isOutdoor }) => isOutdoor)).toEqual([true, false]);
    expect(model.rooms[0]?.box).toEqual({ south: 1, east: 2, bottom: 3, north: 4, west: 5, top: 6 });
    expect(readModel(files)).toEqual({ id: 0, rooms: [], roomFileIds: [] });
  });
});

describe('readRoomTriangles', () => {
  it('keeps what a character bumps into', () => {
    expect([...readRoomTriangles(createRoom([FIRST, SECOND]))]).toEqual([...FIRST, ...SECOND]);
    expect([...readRoomTriangles(createRoom([FIRST, SECOND], [0x04, 0x08]))]).toEqual(SECOND);
    expect([...readRoomTriangles(createRoom([FIRST, SECOND], [0x08, 0x00]))]).toEqual(FIRST);
    expect(readRoomTriangles(createChunk('MVER', createBytes(4)))).toHaveLength(0);
  });

  it('comes with the box of the room', () => {
    expect(readRoomBox(createRoom([FIRST]))).toMatchObject({ south: -5, north: 5 });
  });
});

describe('placeTriangles', () => {
  it('turns, grows, and moves the triangles', () => {
    const placed = placeTriangles(Float32Array.from(SECOND), { id: 1, fileId: 1, x: 100, y: 50, z: 7, turn: Math.PI / 2, scale: 2 });
    expect([...placed].map((value) => Math.round(value))).toEqual([100, 50, 17, 100, 52, 17, 98, 50, 17]);
  });
});
