// Works out which tiles make up a zone map and draws them. Every part that a player would have to uncover is shown.
import fs from 'node:fs';
import path from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { countTo } from '../requests/batch.ts';
import { downloadClientFile } from '../requests/download.ts';
import type { MapTables } from './map-tables.ts';
import { type Picture, decodeTexture } from './texture.ts';

/** A tile and where it goes on a map, in pixels. */
interface MapTile {
  readonly fileId: number;
  readonly left: number;
  readonly top: number;
  /** The part of the tile that holds something, from its top left corner. */
  readonly width: number;
  readonly height: number;
}

/** Everything needed to draw one map. */
interface MapPlan {
  readonly pictureId: number;
  readonly width: number;
  readonly height: number;
  /** The tiles from the bottom to the top. */
  readonly tiles: readonly MapTile[];
  /** Tells whether the map needs to be drawn again. */
  readonly tileKey: string;
}

const TILE = 256;
/** The part of the tiles that the game shows. */
const VISIBLE = { width: 1002, height: 668 };
const SMALL_WIDTH = 520;

const planMap = ({ tiles, overlays, overlayTiles }: MapTables, pictureId: number, artId: number): MapPlan | null => {
  const ground = tiles.filter(({ UiMapArtID, LayerIndex }) => UiMapArtID === artId && LayerIndex === 0);
  if (ground.length === 0) return null;
  const parts = overlays
    .filter(({ UiMapArtID }) => UiMapArtID === artId)
    .flatMap((overlay) =>
      overlayTiles.filter(({ WorldMapOverlayID, LayerIndex }) => WorldMapOverlayID === overlay.ID && LayerIndex === 0).map((tile) => ({ overlay, tile })),
    );
  const keys = [
    ...ground.map(({ RowIndex, ColIndex, FileDataID }) => `${RowIndex}.${ColIndex}.${FileDataID}`),
    ...parts.map(({ overlay, tile }) => `${overlay.ID}.${tile.FileDataID}`),
  ];
  return {
    pictureId,
    width: Math.max(...ground.map(({ ColIndex }) => ColIndex + 1)) * TILE,
    height: Math.max(...ground.map(({ RowIndex }) => RowIndex + 1)) * TILE,
    tiles: [
      ...ground.map(({ FileDataID, ColIndex, RowIndex }) => ({ fileId: FileDataID, left: ColIndex * TILE, top: RowIndex * TILE, width: TILE, height: TILE })),
      ...parts.map(({ overlay, tile }) => ({
        fileId: tile.FileDataID,
        left: overlay.OffsetX + tile.ColIndex * TILE,
        top: overlay.OffsetY + tile.RowIndex * TILE,
        width: overlay.TextureWidth - tile.ColIndex * TILE,
        height: overlay.TextureHeight - tile.RowIndex * TILE,
      })),
    ],
    tileKey: keys.toSorted().join(','),
  };
};

const planMaps = (tables: MapTables, pictureIds: ReadonlySet<number>): readonly MapPlan[] => {
  const artOf = new Map(tables.arts.filter(({ PhaseID }) => PhaseID === 0).map(({ UiMapID, UiMapArtID }) => [UiMapID, UiMapArtID]));
  return [...pictureIds].flatMap((pictureId) => {
    const artId = artOf.get(pictureId);
    return artId === undefined ? [] : (planMap(tables, pictureId, artId) ?? []);
  });
};

/** Reads a tile, and downloads it the first time. */
const readTile = async (fileId: number, stateFolder: string): Promise<Picture> => {
  const file = path.join(stateFolder, 'maps/raw', `${fileId}.blp`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, await downloadClientFile(fileId));
  }
  return decodeTexture(fs.readFileSync(file));
};

const cropPicture = ({ width: fullWidth, rgba }: Picture, width: number, height: number): Buffer => {
  const cropped = Buffer.alloc(width * height * 4);
  for (const row of countTo(height)) cropped.set(rgba.subarray(row * fullWidth * 4, (row * fullWidth + width) * 4), row * width * 4);
  return cropped;
};

/** A tile cut to the part that holds something and lies on the map, or nothing when that part is empty. */
const placeTile = async (tile: MapTile, plan: MapPlan, stateFolder: string): Promise<readonly OverlayOptions[]> => {
  const picture = await readTile(tile.fileId, stateFolder);
  const width = Math.min(picture.width, tile.width, plan.width - tile.left);
  const height = Math.min(picture.height, tile.height, plan.height - tile.top);
  if (width <= 0 || height <= 0) return [];
  return [{ input: cropPicture(picture, width, height), raw: { width, height, channels: 4 }, left: tile.left, top: tile.top }];
};

/** Draws a map as a small picture and a full size one. */
const drawMap = async (plan: MapPlan, [smallFile, fullFile]: readonly [small: string, full: string], stateFolder: string): Promise<void> => {
  const { width, height, tiles } = plan;
  const layers: OverlayOptions[] = [];
  for (const tile of tiles) layers.push(...(await placeTile(tile, plan, stateFolder)));
  const map = await sharp({ create: { width, height, channels: 4, background: '#000' } }).composite(layers).png().toBuffer();
  const visible = sharp(map).extract({ left: 0, top: 0, width: Math.min(VISIBLE.width, width), height: Math.min(VISIBLE.height, height) });
  await visible.clone().resize({ width: SMALL_WIDTH }).webp({ quality: 72 }).toFile(smallFile);
  await visible.clone().webp({ quality: 70 }).toFile(fullFile);
};

export { drawMap, planMaps };
export type { MapPlan, MapTile };
