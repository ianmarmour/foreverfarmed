// Writes the pictures of a dungeon's map, and its floors for the 3D view.
import fs from 'node:fs';
import path from 'node:path';
import { type DungeonPoint, dungeonFloorsSchema } from '../../../schema/dungeon-map.ts';
import type { ClientFiles } from '../../client/client-files.ts';
import type { Box } from '../../client/models.ts';
import { writeData } from '../../files.ts';
import { roundTo } from '../../round.ts';
import { MAP_MARGIN, type MappedRoute } from './map-file.ts';
import { drawMap } from './map-picture.ts';
import { listNearFloors } from '../floors/near-floors.ts';
import type { RoutePack } from '../route/route.ts';

/** Where a dungeon's map goes. */
interface MapTarget {
  readonly folder: string;
  /** The name of its files. */
  readonly mapName: string;
  readonly mapId: number;
}

/** What the log says about a map. */
interface DrawnImages {
  readonly squareCount: number;
  readonly pieceCount: number;
}

/** The most pixels from side to side. */
const MOST_PIXELS = 2048;
const QUALITY = 78;
/** Yards that a floor may be below a room's own box. */
const FLOOR_SLACK = 2;
/** The floors file counts heights in twentieths of a yard. */
const HEIGHT_STEPS = 20;

const writeFloors = (file: string, squares: readonly DungeonPoint[]): void => {
  const lowest = squares.reduce((least, { height }) => Math.min(least, height), Infinity);
  const numbers = Int16Array.from(squares.flatMap(({ east, south, height }) => [east, south, Math.round((height - lowest) * HEIGHT_STEPS)]));
  writeData(file, dungeonFloorsSchema, { lowestHeight: roundTo(lowest, 2), squares: Buffer.from(numbers.buffer).toString('base64') });
};

/** Removes the pictures of the parts from before. The map may have fewer parts now. */
const removePartImages = ({ folder, mapName }: MapTarget): void => {
  const isPart = (name: string): boolean => name.startsWith(`${mapName}.`) && /^\d+\.webp$/.test(name.slice(mapName.length + 1));
  for (const name of fs.readdirSync(folder).filter(isPart)) fs.unlinkSync(path.join(folder, name));
};

const writeImages = async (client: ClientFiles, { route, partStarts, frame }: MappedRoute, target: MapTarget): Promise<DrawnImages> => {
  const { folder, mapName, mapId } = target;
  const { north, west, size: [width, height] } = frame;
  /** Draws the rooms that have some of the squares in them. */
  const writeImage = async (squares: readonly DungeonPoint[], name: string): Promise<number> => {
    const isUsed = (box: Box): boolean =>
      squares.some(({ east, south, height: floor }) => {
        const [x, y] = [north - south, west - east];
        return x >= box.south && x <= box.north && y >= box.east && y <= box.west && floor >= box.bottom - FLOOR_SLACK && floor <= box.top;
      });
    const { image, pieceCount } = await drawMap(client, mapId, { south: north - height, east: west - width, north, west }, isUsed);
    await image.resize(MOST_PIXELS, MOST_PIXELS, { fit: 'inside', withoutEnlargement: true }).webp({ quality: QUALITY }).toFile(path.join(folder, name));
    return pieceCount;
  };
  const listSquares = (way: readonly number[], packs: readonly RoutePack[]): readonly DungeonPoint[] =>
    listNearFloors(route.grid, [...way, ...packs.map(({ floor }) => floor)], MAP_MARGIN, frame);

  fs.mkdirSync(folder, { recursive: true });
  const squares = listSquares(route.way, route.packs);
  const pieceCount = await writeImage(squares, `${mapName}.webp`);
  writeFloors(path.join(folder, `${mapName}.floors.json`), squares);
  removePartImages(target);
  if (partStarts.length > 1) {
    for (const [part, start] of partStarts.entries()) {
      const end = partStarts[part + 1] ?? Infinity;
      const packs = route.packs.filter(({ at }) => at !== null && at >= start && at < end);
      await writeImage(listSquares(route.way.slice(start, end), packs), `${mapName}.${part + 1}.webp`);
    }
  }
  return { squareCount: squares.length, pieceCount };
};

export { writeImages };
export type { DrawnImages, MapTarget };
