import { describe, expect, it } from 'vitest';
import { decodeTexture } from './texture.ts';

const RED = 0b11111_000000_00000;
const BLUE = 0b00000_000000_11111;

/** A picture file with 4 x 4 pixels. */
const createFile = (encoding: number, alphaDepth: number, alphaType: number, data: Buffer, palette = Buffer.alloc(1024)): Buffer => {
  const header = Buffer.alloc(148);
  header.write('BLP2', 'latin1');
  header.set([encoding, alphaDepth, alphaType], 8);
  header.writeUInt32LE(4, 12);
  header.writeUInt32LE(4, 16);
  header.writeUInt32LE(header.length + palette.length, 20);
  header.writeUInt32LE(data.length, 84);
  return Buffer.concat([header, palette, data]);
};

/** Two colors, and the choice of each of the first four pixels. */
const createColors = (first: number, second: number, choices: readonly number[]): Buffer => {
  const block = Buffer.alloc(8);
  block.writeUInt16LE(first, 0);
  block.writeUInt16LE(second, 2);
  block.writeUInt8(choices.reduce((packed, choice, index) => packed | (choice << (2 * index)), 0), 4);
  return block;
};

const readPixels = (file: Buffer, count: number): readonly (readonly number[])[] => {
  const { rgba } = decodeTexture(file);
  return Array.from({ length: count }, (_, pixel) => [...rgba.subarray(pixel * 4, (pixel + 1) * 4)]);
};

describe('decodeTexture', () => {
  it('blends the colors of a DXT1 block', () => {
    expect(readPixels(createFile(2, 0, 0, createColors(RED, BLUE, [0, 1, 2, 3])), 4)).toEqual([[255, 0, 0, 255], [0, 0, 255, 255], [170, 0, 85, 255], [85, 0, 170, 255]]);
  });

  it('has a clear pixel in a DXT1 block whose colors are in reverse', () => {
    expect(readPixels(createFile(2, 1, 0, createColors(BLUE, RED, [0, 1, 2, 3])), 4)).toEqual([[0, 0, 255, 255], [255, 0, 0, 255], [127, 0, 127, 255], [127, 0, 127, 0]]);
  });

  it('reads the opacity levels of a DXT3 block', () => {
    const data = Buffer.concat([Buffer.from([0xf0, 0x08, 0, 0, 0, 0, 0, 0]), createColors(RED, BLUE, [0, 0, 0, 0])]);

    expect(readPixels(createFile(2, 8, 1, data), 4).map(([, , , alpha]) => alpha)).toEqual([0, 255, 136, 0]);
  });

  it('blends the opacity of a DXT5 block', () => {
    const choices = 0 | (1 << 3) | (2 << 6) | (7 << 9);
    const data = Buffer.concat([Buffer.from([210, 0, choices & 255, choices >> 8, 0, 0, 0, 0]), createColors(RED, BLUE, [0, 0, 0, 0])]);

    expect(readPixels(createFile(2, 8, 7, data), 4).map(([, , , alpha]) => alpha)).toEqual([210, 0, 180, 30]);
  });

  it('looks up the colors of a palette', () => {
    const palette = Buffer.alloc(1024);
    palette.set([1, 2, 3, 0], 5 * 4);

    expect(readPixels(createFile(1, 8, 0, Buffer.concat([Buffer.alloc(16, 5), Buffer.alloc(16, 200)]), palette), 1)).toEqual([[3, 2, 1, 200]]);
  });

  it('puts plain pixels in order', () => {
    expect(readPixels(createFile(3, 8, 0, Buffer.alloc(64, Buffer.from([1, 2, 3, 4]))), 1)).toEqual([[3, 2, 1, 4]]);
  });

  it('refuses other files', () => {
    expect(() => decodeTexture(Buffer.from('<html>'))).toThrow('not a BLP2 picture');
    expect(() => decodeTexture(createFile(9, 0, 0, Buffer.alloc(8)))).toThrow('encoding 9');
  });
});
