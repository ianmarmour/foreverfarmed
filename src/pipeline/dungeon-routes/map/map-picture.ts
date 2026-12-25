// Draws the map of a dungeon from the pictures of the game's minimap.
import sharp, { type Sharp } from 'sharp';
import { runInBatches } from '../../requests/batch.ts';
import type { ClientFiles } from '../../client/client-files.ts';
import type { Box } from '../../client/models.ts';
import { type Area, TILE_YARDS } from '../../client/tiles.ts';
import { type Picture, decodeTexture } from '../../pictures/texture.ts';
import { type MapPiece, ROOM_SCALE, listMapPieces } from './map-pieces.ts';
import { READS_AT_ONCE, readDungeonFiles } from '../floors/solids.ts';

/** A picture that pieces are drawn on. North is up. */
interface Canvas {
  readonly width: number;
  readonly height: number;
  /** Pixels for each yard. */
  readonly scale: number;
  readonly area: Area;
  readonly rgba: Buffer;
}

/** Red, green, and blue, each multiplied by the opacity, and the opacity. */
type Color = readonly [red: number, green: number, blue: number, opacity: number];

interface DrawnMap {
  readonly image: Sharp;
  /** How many pictures of the game it is made of. */
  readonly pieceCount: number;
}

const TILE_PIXELS = 512;
const CHANNELS = 4;
const OPAQUE = 255;
/** The picture of a tile has this color where the tile has no ground. */
const NO_GROUND = [112, 113, 112];

/** Finds the color between the four closest pixels. */
const samplePicture = ({ rgba, width, height }: Picture, across: number, down: number): Color => {
  const [left, top] = [Math.max(0, across - 0.5), Math.max(0, down - 0.5)];
  const [column, row] = [Math.floor(left), Math.floor(top)];
  const [right, bottom] = [left - column, top - row];
  const [nextColumn, nextRow] = [Math.min(width - 1, column + 1), Math.min(height - 1, row + 1)];
  let [red, green, blue, opacity] = [0, 0, 0, 0];
  const addPixel = (pixelColumn: number, pixelRow: number, share: number): void => {
    const index = (pixelRow * width + pixelColumn) * CHANNELS;
    const weight = share * (rgba[index + 3] ?? 0);
    red += (rgba[index] ?? 0) * weight;
    green += (rgba[index + 1] ?? 0) * weight;
    blue += (rgba[index + 2] ?? 0) * weight;
    opacity += weight;
  };
  addPixel(column, row, (1 - right) * (1 - bottom));
  addPixel(nextColumn, row, right * (1 - bottom));
  addPixel(column, nextRow, (1 - right) * bottom);
  addPixel(nextColumn, nextRow, right * bottom);
  return [red, green, blue, opacity];
};

/** Lays a color over a pixel. What is under it stays visible as far as the color is see-through. */
const layColor = (rgba: Buffer, index: number, [red, green, blue, opacity]: Color): void => {
  const under = 1 - opacity / OPAQUE;
  for (const [channel, value] of [red, green, blue].entries()) rgba[index + channel] = Math.round(value / OPAQUE + (rgba[index + channel] ?? 0) * under);
  rgba[index + 3] = Math.max(Math.round(opacity), rgba[index + 3] ?? 0);
};

const drawPiece = ({ width, height, scale, area, rgba }: Canvas, piece: MapPiece, texture: Picture): void => {
  const left = Math.max(0, Math.floor((area.west - piece.area.west) * scale));
  const right = Math.min(width, Math.ceil((area.west - piece.area.east) * scale));
  const top = Math.max(0, Math.floor((area.north - piece.area.north) * scale));
  const bottom = Math.min(height, Math.ceil((area.north - piece.area.south) * scale));
  for (let row = top; row < bottom; row += 1) {
    for (let column = left; column < right; column += 1) {
      const { across, down } = piece.findPixel(area.north - (row + 0.5) / scale, area.west - (column + 0.5) / scale, texture.width, texture.height);
      if (across < 0 || down < 0 || across >= texture.width || down >= texture.height) continue;
      const color = samplePicture(texture, across, down);
      if (color[3] >= 1) layColor(rgba, (row * width + column) * CHANNELS, color);
    }
  }
};

/** Makes a tile's picture see-through where the tile has no ground. */
const clearNoGround = (texture: Picture): Picture => {
  const rgba = Buffer.from(texture.rgba);
  for (let index = 0; index < rgba.length; index += CHANNELS) if (NO_GROUND.every((value, channel) => rgba[index + channel] === value)) rgba[index + 3] = 0;
  return { ...texture, rgba };
};

/** Whether a picture shows anything. A room that was saved without a picture is black. */
const hasPicture = ({ rgba }: Picture): boolean => rgba.some((value, index) => index % CHANNELS < 3 && value > 0);

/** Draws the map of an area, with the rooms that are used. */
const drawMap = async (client: ClientFiles, mapId: number, area: Area, isUsed: (box: Box) => boolean): Promise<DrawnMap> => {
  const pieces = await listMapPieces(client, await readDungeonFiles(client, mapId, area), isUsed);
  const scale = pieces.some(({ isGround }) => !isGround) ? ROOM_SCALE : TILE_PIXELS / TILE_YARDS;
  const [width, height] = [Math.round((area.west - area.east) * scale), Math.round((area.north - area.south) * scale)];
  const canvas: Canvas = { width, height, scale, area, rgba: Buffer.alloc(width * height * CHANNELS) };
  const textures = await runInBatches(pieces, READS_AT_ONCE, async ({ pictureId }) => decodeTexture(await client.readFile(pictureId)));
  for (const [index, piece] of pieces.entries()) {
    const texture = textures[index];
    if (texture && hasPicture(texture)) drawPiece(canvas, piece, piece.isGround ? clearNoGround(texture) : texture);
  }
  return { image: sharp(canvas.rgba, { raw: { width, height, channels: CHANNELS } }), pieceCount: pieces.length };
};

export { drawMap };
