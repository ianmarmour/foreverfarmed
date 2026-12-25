// Converts the pictures that the game's minimap shows, for zooming far into a route: `minimap/<map>/<column>_<row>.webp`,
// one for each terrain tile under a zone with herbs or ore. A pixel is about one yard.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { type ZoneNodes, nodeCatalogSchema } from '../../schema/gathering.ts';
import { type ClientFiles, openClientFiles } from '../client/client-files.ts';
import { type Tile, findTileArea, isOverlapping, readTiles } from '../client/tiles.ts';
import { downloadClientFile } from '../requests/download.ts';
import { attempt } from '../fallback.ts';
import { readData, readOptionalData, writeData } from '../files.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { decodeTexture } from './texture.ts';

/** One tile's picture. */
interface MinimapTile {
  /** The map, column, and row, such as `0/32_41`. */
  readonly key: string;
  /** The ID of its picture in the game client. */
  readonly fileId: number;
}

const PIXELS = 512;

/** `state/terrain/minimap.json`: the file ID that each tile was made from. */
const convertedSchema = z.record(z.string(), z.number());

const isUnderZone = (tile: Tile, { box: [south, east, north, west] }: ZoneNodes): boolean => isOverlapping(findTileArea(tile), { south, east, north, west });

/** Finds the tiles of a map that lie under a zone. */
const findTiles = async (mapId: number, zones: readonly ZoneNodes[], client: ClientFiles): Promise<readonly MinimapTile[]> => {
  const indexId = client.findMapIndex(mapId);
  const tiles = indexId > 0 ? readTiles(await client.readFile(indexId)) : [];
  return tiles
    .filter((tile) => tile.terrainId > 0 && tile.pictureId > 0 && zones.some((zone) => isUnderZone(tile, zone)))
    .map(({ column, row, pictureId }) => ({ key: `${mapId}/${column}_${row}`, fileId: pictureId }));
};

const convertTile = async ({ fileId }: MinimapTile, file: string): Promise<void> => {
  const { rgba, width, height } = decodeTexture(await downloadClientFile(fileId));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(rgba, { raw: { width, height, channels: 4 } }).resize(PIXELS, PIXELS).webp({ quality: 62 }).toFile(file);
};

const updateMinimap = async (context: PipelineContext): Promise<void> => {
  const { dataFolder, stateFolder, log } = context;
  const { zones } = readData(path.join(dataFolder, 'nodes.json'), nodeCatalogSchema);
  const client = openClientFiles(context);
  const zonesByMap = [...Map.groupBy(zones.values(), ({ mapId }) => mapId)];
  const tiles = (await Promise.all(zonesByMap.map(([mapId, onMap]) => findTiles(mapId, onMap, client)))).flat();
  const findFile = (key: string): string => path.join(dataFolder, 'minimap', `${key}.webp`);

  const convertedFile = path.join(stateFolder, 'terrain/minimap.json');
  const before = readOptionalData(convertedFile, convertedSchema) ?? {};
  const changed = tiles.filter(({ key, fileId }) => before[key] !== fileId || !fs.existsSync(findFile(key)));
  const converted = new Map(Object.entries(before));
  for (const tile of changed) {
    const task = async (): Promise<boolean> => {
      await convertTile(tile, findFile(tile.key));
      return true;
    };
    if (await attempt(context, { task, consequence: `Tile ${tile.key} stays as it was`, fallback: false })) converted.set(tile.key, tile.fileId);
  }

  const wanted = new Set(tiles.map(({ key }) => key));
  for (const key of [...converted.keys()].filter((tileKey) => !wanted.has(tileKey))) {
    fs.rmSync(findFile(key), { force: true });
    converted.delete(key);
  }
  writeData(convertedFile, convertedSchema, Object.fromEntries(converted));
  log(`${tiles.length} tiles, ${changed.length} of them new or changed`);
};

const minimapStep: PipelineStep = { name: 'minimap', run: updateMinimap };

export { minimapStep };
