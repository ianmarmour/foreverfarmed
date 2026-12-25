// The index of a map (WDT) lists the files of its terrain tiles. In the world, x runs north, y runs west, and z runs up, all in
// yards.
import { countTo } from '../requests/batch.ts';
import { findChunk, readChunks } from './chunks.ts';

/** A terrain tile, and the IDs of its files. */
interface Tile {
  /** Counts from west to east. */
  readonly column: number;
  /** Counts from north to south. */
  readonly row: number;
  /** The heights, holes, and water (ADT). */
  readonly terrainId: number;
  /** The models that stand on it, or 0. */
  readonly placementsId: number;
  /** The picture that the game's minimap shows, or 0. */
  readonly pictureId: number;
}

/** A rectangle of the world, in yards. */
interface Area {
  readonly south: number;
  readonly east: number;
  readonly north: number;
  readonly west: number;
}

/** Yards from one side of a tile to the other. */
const TILE_YARDS = 1600 / 3;
/** A map has this many tiles from side to side, and the middle of the world is between the two middle ones. */
const TILES_ACROSS = 64;
const BYTES_PER_TILE = 32;

/** Lists the tiles that have any file. A dungeon that is one big model has none. */
const readTiles = (index: Buffer): readonly Tile[] => {
  const files = findChunk(readChunks(index), 'MAID');
  if (!files) throw new Error('The index of the map lists no files for its tiles.');
  return countTo(TILES_ACROSS ** 2)
    .map((position): Tile => {
      const offset = files.start + position * BYTES_PER_TILE;
      return {
        column: position % TILES_ACROSS,
        row: Math.floor(position / TILES_ACROSS),
        terrainId: index.readUInt32LE(offset),
        placementsId: index.readUInt32LE(offset + 4),
        pictureId: index.readUInt32LE(offset + 28),
      };
    })
    .filter(({ terrainId, placementsId }) => terrainId > 0 || placementsId > 0);
};

const findTileArea = ({ column, row }: Pick<Tile, 'column' | 'row'>): Area => {
  const north = (TILES_ACROSS / 2 - row) * TILE_YARDS;
  const west = (TILES_ACROSS / 2 - column) * TILE_YARDS;
  return { north, west, south: north - TILE_YARDS, east: west - TILE_YARDS };
};

const isOverlapping = (first: Area, second: Area): boolean =>
  first.north > second.south && first.south < second.north && first.west > second.east && first.east < second.west;

export { TILE_YARDS, findTileArea, isOverlapping, readTiles };
export type { Area, Tile };
