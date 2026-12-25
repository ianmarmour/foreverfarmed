// Decodes the pictures of the game client. They are BLP2 files, whose first picture is a palette, blocks of 4 x 4 pixels
// compressed as DXT, or plain pixels.
import { countTo } from '../requests/batch.ts';

interface Picture {
  readonly width: number;
  readonly height: number;
  /** Red, green, blue, and opacity of each pixel, row by row. */
  readonly rgba: Uint8Array;
}

/** Red, green, and blue from 0 to 255. */
type Color = readonly [red: number, green: number, blue: number];

/** DXT1 has at most one bit of opacity, DXT3 has 16 levels, and DXT5 blends between two. */
type BlockFormat = 'dxt1' | 'dxt3' | 'dxt5';

const HEADER = { encoding: 8, alphaDepth: 9, alphaType: 10, width: 12, height: 16, start: 20, length: 84, palette: 148 };
const PALETTE_LENGTH = 1024;
const BLOCK_PIXELS = countTo(16);
const BLACK: Color = [0, 0, 0];

/** The opacity of a pixel of a palette picture, which stands after all of its colors. */
const readPaletteAlpha = (alpha: Buffer, depth: number, pixel: number): number => {
  if (depth === 8) return alpha.readUInt8(pixel);
  return depth === 1 ? ((alpha.readUInt8(pixel >> 3) >> (pixel & 7)) & 1) * 255 : 255;
};

const decodePalette = (data: Buffer, palette: Buffer, alphaDepth: number, pixels: number): Uint8Array => {
  const rgba = new Uint8Array(pixels * 4);
  const alpha = data.subarray(pixels);
  for (const pixel of countTo(pixels)) {
    const color = data.readUInt8(pixel) * 4;
    rgba.set([palette.readUInt8(color + 2), palette.readUInt8(color + 1), palette.readUInt8(color), readPaletteAlpha(alpha, alphaDepth, pixel)], pixel * 4);
  }
  return rgba;
};

const decodePlain = (data: Buffer, pixels: number): Uint8Array => {
  const rgba = Uint8Array.from(data.subarray(0, pixels * 4));
  for (const pixel of countTo(pixels)) rgba.set([data.readUInt8(pixel * 4 + 2), data.readUInt8(pixel * 4 + 1), data.readUInt8(pixel * 4)], pixel * 4);
  return rgba;
};

/** Unpacks a color with 5 bits of red, 6 of green, and 5 of blue. */
const unpackColor = (packed: number): Color => [(((packed >> 11) & 31) * 255) / 31, (((packed >> 5) & 63) * 255) / 63, ((packed & 31) * 255) / 31];

const blendColors = (first: Color, second: Color, firstShare: number, secondShare: number): Color => {
  const [red, green, blue] = first;
  const [otherRed, otherGreen, otherBlue] = second;
  const blend = (value: number, other: number): number => (firstShare * value + secondShare * other) / (firstShare + secondShare);
  return [blend(red, otherRed), blend(green, otherGreen), blend(blue, otherBlue)];
};

/** The opacity of each pixel of a DXT5 block, which picks one of eight levels with 3 bits. */
const readBlendedAlphas = (block: Buffer): readonly number[] => {
  const first = block.readUInt8(0);
  const last = block.readUInt8(1);
  const steps = first > last ? 7 : 5;
  const between = countTo(steps - 1).map((step) => ((steps - step - 1) * first + (step + 1) * last) / steps);
  const levels = first > last ? [first, last, ...between] : [first, last, ...between, 0, 255];
  const choices = block.readUIntLE(2, 6);
  return BLOCK_PIXELS.map((pixel) => levels[Math.floor(choices / 8 ** pixel) % 8] ?? 255);
};

/** The four colors that a block's pixels pick from, and the opacity of each pixel. */
const readBlock = (block: Buffer, format: BlockFormat): { readonly colors: readonly Color[]; readonly alphas: readonly number[] } => {
  const packed = [block.readUInt16LE(block.length - 8), block.readUInt16LE(block.length - 6)] as const;
  const [first, second] = [unpackColor(packed[0]), unpackColor(packed[1])];
  if (format === 'dxt1' && packed[0] <= packed[1]) {
    const choices = block.readUInt32LE(4);
    const alphas = BLOCK_PIXELS.map((pixel) => (((choices >> (2 * pixel)) & 3) === 3 ? 0 : 255));
    return { colors: [first, second, blendColors(first, second, 1, 1), blendColors(first, second, 1, 1)], alphas };
  }
  const colors = [first, second, blendColors(first, second, 2, 1), blendColors(first, second, 1, 2)];
  if (format === 'dxt1') return { colors, alphas: BLOCK_PIXELS.map(() => 255) };
  if (format === 'dxt5') return { colors, alphas: readBlendedAlphas(block) };
  return { colors, alphas: BLOCK_PIXELS.map((pixel) => ((block.readUInt8(pixel >> 1) >> ((pixel & 1) * 4)) & 15) * 17) };
};

const decodeBlocks = (data: Buffer, width: number, height: number, format: BlockFormat): Uint8Array => {
  const rgba = new Uint8Array(width * height * 4);
  const length = format === 'dxt1' ? 8 : 16;
  const columns = Math.ceil(width / 4);
  for (const index of countTo(columns * Math.ceil(height / 4))) {
    const block = data.subarray(index * length, (index + 1) * length);
    const { colors, alphas } = readBlock(block, format);
    const choices = block.readUInt32LE(length - 4);
    for (const pixel of BLOCK_PIXELS) {
      const x = (index % columns) * 4 + (pixel & 3);
      const y = Math.floor(index / columns) * 4 + (pixel >> 2);
      if (x >= width || y >= height) continue;
      const [red, green, blue] = colors[(choices >> (2 * pixel)) & 3] ?? BLACK;
      rgba.set([red, green, blue, alphas[pixel] ?? 255], (y * width + x) * 4);
    }
  }
  return rgba;
};

const findBlockFormat = (alphaDepth: number, alphaType: number): BlockFormat => {
  if (alphaDepth <= 1) return 'dxt1';
  return alphaType === 7 ? 'dxt5' : 'dxt3';
};

const decodePixels = (file: Buffer, width: number, height: number): Uint8Array => {
  const encoding = file.readUInt8(HEADER.encoding);
  const alphaDepth = file.readUInt8(HEADER.alphaDepth);
  const start = file.readUInt32LE(HEADER.start);
  const data = file.subarray(start, start + file.readUInt32LE(HEADER.length));
  switch (encoding) {
    case 1:
      return decodePalette(data, file.subarray(HEADER.palette, HEADER.palette + PALETTE_LENGTH), alphaDepth, width * height);
    case 2:
      return decodeBlocks(data, width, height, findBlockFormat(alphaDepth, file.readUInt8(HEADER.alphaType)));
    case 3:
      return decodePlain(data, width * height);
    default:
      throw new Error(`Pictures with the BLP encoding ${encoding} are not supported.`);
  }
};

/** Decodes a BLP2 file at its full size. */
const decodeTexture = (file: Buffer): Picture => {
  if (file.toString('latin1', 0, 4) !== 'BLP2') throw new Error('The file is not a BLP2 picture.');
  const width = file.readUInt32LE(HEADER.width);
  const height = file.readUInt32LE(HEADER.height);
  return { width, height, rgba: decodePixels(file, width, height) };
};

export { decodeTexture };
export type { Picture };
