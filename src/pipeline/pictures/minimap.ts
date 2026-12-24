// Converts the pictures that the game's minimap shows, for zooming far into a route: `minimap/<map>/<column>_<row>.webp`,
// one for each terrain tile under a zone with herbs or ore. A pixel is about one yard.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { type ZoneNodes, nodeCatalogSchema } from '../../schema/gathering.ts';
import { downloadClientFile } from '../download.ts';
import { attempt } from '../fallback.ts';
import { readData, readOptionalData, writeData } from '../files.ts';
import { TILE, readMinimaps, tileCorner } from '../lib/terrain.ts';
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

const isUnderZone = (column: number, row: number, { box: [south, east, north, west] }: ZoneNodes): boolean => {
  const [top, left] = tileCorner(column, row);
  return top > south && top - TILE < north && left > east && left - TILE < west;
};

/** The tiles of a map that lie under a zone. The paths step downloads the file that lists them. */
const findTiles = (mapId: number, zones: readonly ZoneNodes[], { stateFolder, log }: PipelineContext): readonly MinimapTile[] => {
  const indexFile = path.join(stateFolder, 'terrain/raw', `wdt-${mapId}.bin`);
  if (!fs.existsSync(indexFile)) {
    log(`Map ${mapId} has no terrain yet. Run npm run pipeline -- paths first.`);
    return [];
  }
  return readMinimaps(fs.readFileSync(indexFile))
    .filter(([column, row]) => zones.some((zone) => isUnderZone(column, row, zone)))
    .map(([column, row, fileId]) => ({ key: `${mapId}/${column}_${row}`, fileId }));
};

const convertTile = async ({ fileId }: MinimapTile, file: string): Promise<void> => {
  const { rgba, width, height } = decodeTexture(await downloadClientFile(fileId));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(rgba, { raw: { width, height, channels: 4 } }).resize(PIXELS, PIXELS).webp({ quality: 62 }).toFile(file);
};

const updateMinimap = async (context: PipelineContext): Promise<void> => {
  const { dataFolder, stateFolder, log } = context;
  const { zones } = readData(path.join(dataFolder, 'nodes.json'), nodeCatalogSchema);
  const tiles = [...Map.groupBy(zones.values(), ({ mapId }) => mapId)].flatMap(([mapId, onMap]) => findTiles(mapId, onMap, context));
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
