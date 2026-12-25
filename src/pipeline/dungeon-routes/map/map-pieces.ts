// The pictures that the game's minimap shows inside a dungeon: one for each terrain tile, and one for each square of 128
// yards of each room of a model.
import { runInBatches } from '../../requests/batch.ts';
import type { ClientFiles } from '../../client/client-files.ts';
import { type Box, type PlacedModel, type Room, readModel, readRoomBox } from '../../client/models.ts';
import { type Area, TILE_YARDS, type Tile, findTileArea } from '../../client/tiles.ts';
import type { Row } from '../../table.ts';
import { type DungeonFiles, READS_AT_ONCE } from '../floors/solids.ts';

/** Where a place is in a picture, in pixels from its upper left corner. */
interface Pixel {
  readonly across: number;
  readonly down: number;
}

/** A picture and where it goes on the map. */
interface MapPiece {
  readonly pictureId: number;
  /** The part of the world that it covers. */
  readonly area: Area;
  readonly isGround: boolean;
  /** Finds the pixel of a place in the world, in a picture of a given size. */
  readonly findPixel: (x: number, y: number, width: number, height: number) => Pixel;
}

/** A model's own way to count yards: its x and y are turned from the world's. */
interface Turned {
  readonly toWorld: (x: number, y: number) => readonly [x: number, y: number];
  readonly fromWorld: (x: number, y: number) => readonly [x: number, y: number];
}

/** A room's picture and the height of its floor. */
interface RoomPiece extends MapPiece {
  readonly bottom: number;
}

/** Yards from one side of a room's picture to the other, and its pixels for each yard. */
const PICTURE_YARDS = 128;
const ROOM_SCALE = 2;
/** A model whose rooms are this many yards from where its own list has them is saved half turned, as in Dire Maul. */
const TURNED_YARDS = 5;

const createTilePiece = (tile: Tile): MapPiece => {
  const area = findTileArea(tile);
  return {
    pictureId: tile.pictureId,
    area,
    isGround: true,
    findPixel: (x, y, width, height) => ({ across: ((area.west - y) / TILE_YARDS) * width, down: ((area.north - x) / TILE_YARDS) * height }),
  };
};

const createTurned = (model: PlacedModel, turn: number): Turned => {
  const [cosine, sine] = [Math.cos(turn), Math.sin(turn)];
  return {
    toWorld: (x, y) => [model.x + cosine * x - sine * y, model.y + sine * x + cosine * y],
    fromWorld: (x, y) => {
      const [north, west] = [x - model.x, y - model.y];
      return [cosine * north + sine * west, cosine * west - sine * north];
    },
  };
};

/** Finds the part of the world around a rectangle in a model's own yards. */
const turnArea = ({ toWorld }: Turned, { south, east, north, west }: Area): Area => {
  const corners = [toWorld(south, east), toWorld(north, east), toWorld(south, west), toWorld(north, west)];
  const [rows, columns] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
  return { south: Math.min(...rows), east: Math.min(...columns), north: Math.max(...rows), west: Math.max(...columns) };
};

/** Whether a room is out in the open, or above most others, such as the thorns over Razorfen Kraul. It is drawn first. */
const isBackground = ({ box, isOutdoor }: Room, rooms: readonly Room[]): boolean => {
  const isUnder = ({ box: other }: Room): boolean => {
    const [x, y] = [(other.south + other.north) / 2, (other.east + other.west) / 2];
    return x > box.south && x < box.north && y > box.east && y < box.west;
  };
  return isOutdoor || rooms.filter(isUnder).length > rooms.length / 2;
};

const createRoomPiece = (row: Row, { box }: Room, turned: Turned, bottom: number): RoomPiece => {
  const south = box.south + Number(row.BlockX) * PICTURE_YARDS;
  const east = box.east + Number(row.BlockY) * PICTURE_YARDS;
  return {
    pictureId: Number(row.FileDataID),
    area: turnArea(turned, { south, east, north: south + PICTURE_YARDS, west: east + PICTURE_YARDS }),
    isGround: false,
    bottom,
    findPixel: (x, y, _, height) => {
      const [across, up] = turned.fromWorld(x, y);
      return { across: (across - south) * ROOM_SCALE, down: height - (up - east) * ROOM_SCALE };
    },
  };
};

/** Lists the pictures of a model's rooms that are used. */
const readRoomPieces = async (client: ClientFiles, placed: PlacedModel, isWhole: boolean, isUsed: (box: Box) => boolean): Promise<readonly RoomPiece[]> => {
  const { id, rooms, roomFileIds } = readModel(await client.readFile(placed.fileId));
  const rows = await client.findRows('WMOMinimapTexture', 'WMOID', id);
  if (!rows.some((row) => rooms[Number(row.GroupNum)])) return [];
  const listed = rooms.map(({ box }) => box);
  const saved = isWhole ? await runInBatches(roomFileIds, READS_AT_ONCE, async (roomId) => readRoomBox(await client.readFile(roomId))) : listed;
  const findSouth = (boxes: readonly Box[]): number => boxes.reduce((least, { south }) => Math.min(least, south), Infinity);
  const isTurned = Math.abs(findSouth(saved) - findSouth(listed)) > TURNED_YARDS;
  const turned = createTurned(placed, placed.turn + (isTurned ? Math.PI : 0));
  return rows.flatMap((row) => {
    const room = rooms[Number(row.GroupNum)];
    if (!room) return [];
    const [bottom, top] = [placed.z + room.box.bottom, placed.z + room.box.top];
    if (!isUsed({ ...turnArea(turned, room.box), bottom, top })) return [];
    return [createRoomPiece(row, room, turned, isBackground(room, rooms) ? -Infinity : bottom)];
  });
};

/** Lists the pictures of a dungeon's map in the order in which they are drawn: the ground, and then the lowest rooms first. */
const listMapPieces = async (client: ClientFiles, { whole, tiles, models }: DungeonFiles, isUsed: (box: Box) => boolean): Promise<readonly MapPiece[]> => {
  const rooms: RoomPiece[] = [];
  for (const model of models) rooms.push(...(await readRoomPieces(client, model, whole !== null, isUsed)));
  const ground = tiles.filter(({ terrainId, pictureId }) => terrainId > 0 && pictureId > 0).map(createTilePiece);
  return [...ground, ...rooms.toSorted((first, second) => (first.bottom === second.bottom ? 0 : first.bottom - second.bottom))];
};

export { ROOM_SCALE, listMapPieces };
export type { MapPiece };
