// A minimal BLP2 reader (Blizzard's texture format) for the zone map tiles: the first mip level as RGBA.
// Supports palettized (1), DXT1/3/5 (2) and uncompressed BGRA (3) textures.

export interface Image { width: number; height: number; rgba: Uint8Array }

export function readBlp(buf: Buffer): Image {
  if (buf.toString('latin1', 0, 4) !== 'BLP2') throw new Error('not a BLP2 file');
  const encoding = buf.readUInt8(8), alphaDepth = buf.readUInt8(9), alphaType = buf.readUInt8(10);
  const width = buf.readUInt32LE(12), height = buf.readUInt32LE(16);
  const offset = buf.readUInt32LE(20), size = buf.readUInt32LE(84);
  const data = buf.subarray(offset, offset + size);
  const rgba = new Uint8Array(width * height * 4);
  if (encoding === 1) {
    const palette = buf.subarray(148, 148 + 1024);
    const n = width * height;
    for (let i = 0; i < n; i++) {
      const p = data[i]! * 4;
      rgba[i * 4] = palette[p + 2]!;
      rgba[i * 4 + 1] = palette[p + 1]!;
      rgba[i * 4 + 2] = palette[p]!;
      rgba[i * 4 + 3] = alphaDepth === 8 ? data[n + i]! : alphaDepth === 1 ? ((data[n + (i >> 3)]! >> (i & 7)) & 1) * 255 : 255;
    }
  } else if (encoding === 2) {
    const kind = alphaDepth <= 1 ? 1 : alphaType === 7 ? 5 : 3;
    decodeDxt(data, width, height, kind, rgba);
  } else if (encoding === 3) {
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = data[i * 4 + 2]!;
      rgba[i * 4 + 1] = data[i * 4 + 1]!;
      rgba[i * 4 + 2] = data[i * 4]!;
      rgba[i * 4 + 3] = data[i * 4 + 3]!;
    }
  } else throw new Error(`BLP encoding ${encoding} not supported`);
  return { width, height, rgba };
}

const rgb565 = (c: number): [number, number, number] => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31];

function decodeDxt(data: Buffer, width: number, height: number, kind: 1 | 3 | 5, out: Uint8Array): void {
  const block = kind === 1 ? 8 : 16;
  let at = 0;
  for (let by = 0; by < height; by += 4) {
    for (let bx = 0; bx < width; bx += 4, at += block) {
      const alpha = new Uint8Array(16).fill(255);
      if (kind === 3) {
        for (let i = 0; i < 16; i++) alpha[i] = ((data[at + (i >> 1)]! >> ((i & 1) * 4)) & 15) * 17;
      } else if (kind === 5) {
        const a0 = data[at]!, a1 = data[at + 1]!;
        const table = [a0, a1];
        if (a0 > a1) for (let i = 1; i < 7; i++) table.push(((7 - i) * a0 + i * a1) / 7);
        else { for (let i = 1; i < 5; i++) table.push(((5 - i) * a0 + i * a1) / 5); table.push(0, 255); }
        let bits = 0n;
        for (let i = 0; i < 6; i++) bits |= BigInt(data[at + 2 + i]!) << BigInt(8 * i);
        for (let i = 0; i < 16; i++) alpha[i] = table[Number((bits >> BigInt(3 * i)) & 7n)]!;
      }
      const c = at + block - 8;
      const c0 = data.readUInt16LE(c), c1 = data.readUInt16LE(c + 2);
      const p0 = rgb565(c0), p1 = rgb565(c1);
      const mix = (wa: number, wb: number, alpha = 255): [number, number, number, number] =>
        [(wa * p0[0] + wb * p1[0]) / (wa + wb), (wa * p0[1] + wb * p1[1]) / (wa + wb), (wa * p0[2] + wb * p1[2]) / (wa + wb), alpha];
      const colors = kind !== 1 || c0 > c1 ? [mix(1, 0), mix(0, 1), mix(2, 1), mix(1, 2)] : [mix(1, 0), mix(0, 1), mix(1, 1), mix(1, 1, 0)];
      const bits = data.readUInt32LE(c + 4);
      for (let i = 0; i < 16; i++) {
        const x = bx + (i & 3), y = by + (i >> 2);
        if (x >= width || y >= height) continue;
        const col = colors[(bits >> (2 * i)) & 3]!;
        const o = (y * width + x) * 4;
        out[o] = col[0];
        out[o + 1] = col[1];
        out[o + 2] = col[2];
        out[o + 3] = kind === 1 ? col[3] : alpha[i]!;
      }
    }
  }
}
