// Everything solid in a dungeon. A dungeon is either one big model or terrain with models on it.
import { countTo, runInBatches } from '../../requests/batch.ts';
import type { ClientFiles } from '../../client/client-files.ts';
import { type PlacedModel, readPlacedModels, readWholeModel } from '../../client/models.ts';
import { readSolidModels } from '../../client/solid-models.ts';
import { SQUARES, SQUARE_YARDS, type TerrainBlock, findCorner, findMiddle, readTerrain } from '../../client/terrain.ts';
import { type Area, type Tile, findTileArea, isOverlapping, readTiles } from '../../client/tiles.ts';

/** A dungeon's part of its map. */
interface DungeonFiles {
  /** The one model that the dungeon is, or null for a dungeon with terrain. */
  readonly whole: PlacedModel | null;
  /** The terrain tiles under it. */
  readonly tiles: readonly Tile[];
  /** The models that stand on those tiles, or the one model. */
  readonly models: readonly PlacedModel[];
}

const READS_AT_ONCE = 6;

const readDungeonFiles = async (client: ClientFiles, mapId: number, area: Area): Promise<DungeonFiles> => {
  const index = await client.readFile(client.findMapIndex(mapId));
  const whole = readWholeModel(index);
  if (whole) return { whole, tiles: [], models: [whole] };
  const tiles = readTiles(index).filter((tile) => isOverlapping(findTileArea(tile), area));
  const lists = await runInBatches(
    tiles.filter(({ placementsId }) => placementsId > 0),
    READS_AT_ONCE,
    async ({ placementsId }) => readPlacedModels(await client.readFile(placementsId)),
  );
  return { whole, tiles, models: [...new Map(lists.flat().map((model) => [model.id, model])).values()] };
};

/** Creates the triangles of a block of ground: four around the middle of each square, all facing up. */
const createGround = ({ x, y, heights, isHole }: TerrainBlock): Float32Array => {
  const triangles = countTo(SQUARES ** 2).flatMap((square) => {
    if (isHole[square] === 1) return [];
    const [row, column] = [Math.floor(square / SQUARES), square % SQUARES];
    const [north, west] = [x - row * SQUARE_YARDS, y - column * SQUARE_YARDS];
    const [south, east] = [north - SQUARE_YARDS, west - SQUARE_YARDS];
    const readHeight = (index: number): number => heights[index] ?? 0;
    const middle = [north - SQUARE_YARDS / 2, west - SQUARE_YARDS / 2, readHeight(findMiddle(row, column))];
    const corners = [
      [north, east, readHeight(findCorner(row, column + 1))],
      [north, west, readHeight(findCorner(row, column))],
      [south, west, readHeight(findCorner(row + 1, column))],
      [south, east, readHeight(findCorner(row + 1, column + 1))],
    ];
    return corners.flatMap((corner, index) => [...middle, ...corner, ...(corners[(index + 1) % corners.length] ?? [])]);
  });
  return Float32Array.from(triangles);
};

/** Reads the solid triangles in and around an area: nine numbers for each, which are its corners in world yards. */
const readSolids = async (client: ClientFiles, mapId: number, area: Area): Promise<readonly Float32Array[]> => {
  const { tiles, models } = await readDungeonFiles(client, mapId, area);
  const terrain = await runInBatches(
    tiles.filter(({ terrainId }) => terrainId > 0),
    READS_AT_ONCE,
    async ({ terrainId }) => readTerrain(await client.readFile(terrainId)),
  );
  return [...terrain.flat().map(createGround), ...(await readSolidModels(client, models))];
};

export { READS_AT_ONCE, readDungeonFiles, readSolids };
export type { DungeonFiles };
