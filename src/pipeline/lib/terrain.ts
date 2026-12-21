// The game client's terrain, read from its own files (downloaded from wago.tools by file id):
//   WDT (one per continent): which 533⅓-yard tiles have terrain, and each tile's root ADT file.
//   root ADT (one per tile): 16 × 16 chunks; each has its corner position, 145 heights (a 9 × 9 grid of corners with an
//   8 × 8 grid of centres between them, every 4⅙ yards), which of its 8 × 8 squares are holes (a cave mouth or a
//   building's footprint, where the ground is a separate model), and the water (MH2O) over it.
// World coordinates: x runs north, y west, z up, in yards. A chunk's corner is its north-west corner (largest x and y).

export const TILE = 1600 / 3; // yards
export const CHUNK = TILE / 16;
export const UNIT = CHUNK / 8; // between two height corners

/** Each terrain tile of a continent: [column, row, root ADT file id]. Column counts west to east, row north to south. */
export function readWdt(b: Buffer): [number, number, number][] {
  const maid = chunks(b).get('MAID');
  if (!maid) throw new Error('WDT without MAID');
  const out: [number, number, number][] = [];
  for (let i = 0; i < 4096; i++) {
    const root = b.readUInt32LE(maid[0] + i * 32);
    if (root) out.push([i % 64, Math.floor(i / 64), root]);
  }
  return out;
}

/** Each tile's minimap texture (the picture the game's minimap shows): [column, row, BLP file id]. */
export function readMinimaps(b: Buffer): [number, number, number][] {
  const maid = chunks(b).get('MAID');
  if (!maid) throw new Error('WDT without MAID');
  const out: [number, number, number][] = [];
  for (let i = 0; i < 4096; i++) {
    const mm = b.readUInt32LE(maid[0] + i * 32 + 28);
    if (b.readUInt32LE(maid[0] + i * 32) && mm) out.push([i % 64, Math.floor(i / 64), mm]);
  }
  return out;
}

/** A tile's north-west corner in world yards. */
export const tileCorner = (col: number, row: number): [number, number] => [(32 - row) * TILE, (32 - col) * TILE];

export interface TerrainChunk {
  /** north-west corner, world yards */
  x: number;
  y: number;
  /** 145 heights: rows of 9 corners and 8 centres alternating, absolute z */
  heights: Float32Array;
  /** bit (row * 8 + col) set: that square is a hole */
  holes: bigint;
  /** water surface over each of the 8 × 8 squares (NaN: none) */
  water: Float32Array | null;
}

/** Every chunk of a root ADT. */
export function readAdt(b: Buffer): TerrainChunk[] {
  const top = chunks(b);
  const out: TerrainChunk[] = [];
  const mh2o = top.get('MH2O');
  for (const [i, [s, size]] of (top.all.get('MCNK') ?? []).entries()) {
    const flags = b.readUInt32LE(s);
    // position: (x, y, z) of the chunk's north-west corner
    const x = b.readFloatLE(s + 0x68), y = b.readFloatLE(s + 0x6c), z = b.readFloatLE(s + 0x70);
    const heights = new Float32Array(145);
    // Holes: with the high-resolution flag, 8 bytes, one bit per square; otherwise 16 bits, one per 2 × 2 squares.
    let holes = 0n;
    if (flags & 0x10000) holes = b.readBigUInt64LE(s + 0x14);
    else {
      const low = b.readUInt16LE(s + 0x3c);
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 4; c++)
          if (low & (1 << (r * 4 + c)))
            for (const [dr, dc] of [[0, 0], [0, 1], [1, 0], [1, 1]] as const) holes |= 1n << BigInt((r * 2 + dr) * 8 + c * 2 + dc);
    }
    for (let p = s + 128; p + 8 <= s + size;) {
      const id = tag(b, p), sz = b.readUInt32LE(p + 4);
      if (id === 'MCVT') for (let k = 0; k < 145; k++) heights[k] = z + b.readFloatLE(p + 8 + k * 4);
      p += 8 + sz;
    }
    out.push({ x, y, heights, holes, water: mh2o ? readWater(b, mh2o[0], i) : null });
  }
  return out;
}

/** The water over chunk i, from MH2O: per square, the surface height of the first liquid layer that covers it. */
function readWater(b: Buffer, base: number, i: number): Float32Array | null {
  const h = base + i * 12;
  const first = b.readUInt32LE(h), layers = b.readUInt32LE(h + 4);
  if (!first || !layers) return null;
  const out = new Float32Array(64).fill(NaN);
  for (let l = 0; l < layers; l++) {
    const p = base + first + l * 24;
    const minH = b.readFloatLE(p + 4), maxH = b.readFloatLE(p + 8);
    const x0 = b.readUInt8(p + 12), y0 = b.readUInt8(p + 13), w = b.readUInt8(p + 14), hgt = b.readUInt8(p + 15);
    const exists = b.readUInt32LE(p + 16), verts = b.readUInt32LE(p + 20);
    const vtype = b.readUInt16LE(p + 2); // vertex format: 0 height+depth, 1 height+uv, 2 depth only, 3 height+uv+depth
    let bit = 0;
    for (let r = 0; r < hgt; r++)
      for (let c = 0; c < w; c++, bit++) {
        if (exists && !(b.readUInt8(base + exists + (bit >> 3)) & (1 << (bit & 7)))) continue;
        let level = maxH;
        // With heights per vertex, the square's level is the mean of its four corners.
        if (verts && vtype !== 2 && maxH !== minH) {
          const at = (rr: number, cc: number): number => b.readFloatLE(base + verts + (rr * (w + 1) + cc) * 4);
          level = (at(r, c) + at(r, c + 1) + at(r + 1, c) + at(r + 1, c + 1)) / 4;
        }
        const k = (y0 + r) * 8 + x0 + c;
        if (k < 64 && (Number.isNaN(out[k]!) || level > out[k]!)) out[k] = level;
      }
  }
  return out;
}

const tag = (b: Buffer, p: number): string => b.toString('ascii', p, p + 4).split('').reverse().join('');

/** A file's top-level chunks: the first of each id, and every one of each id under all. */
function chunks(b: Buffer): Map<string, [number, number]> & { all: Map<string, [number, number][]> } {
  const first = new Map<string, [number, number]>() as Map<string, [number, number]> & { all: Map<string, [number, number][]> };
  first.all = new Map();
  for (let o = 0; o + 8 <= b.length;) {
    const id = tag(b, o), size = b.readUInt32LE(o + 4);
    if (!first.has(id)) first.set(id, [o + 8, size]);
    const list = first.all.get(id) ?? [];
    list.push([o + 8, size]);
    first.all.set(id, list);
    o += 8 + size;
  }
  return first;
}

/** A zone's terrain on a grid of UNIT-yard squares over its map's box [minX, minY, maxX, maxY]. Row 0 is the north
 *  edge, column 0 the west (largest y). corner: (rows + 1) × (cols + 1) heights; centre, water: rows × cols (water: the
 *  surface level, NaN for none); hole: 1 where the ground is a separate model; known: 1 where a tile covered it. */
export interface ZoneGrid {
  box: [number, number, number, number];
  rows: number;
  cols: number;
  corner: Float32Array;
  centre: Float32Array;
  water: Float32Array;
  hole: Uint8Array;
  known: Uint8Array;
}

export function zoneGrid(box: [number, number, number, number], chunksOf: Iterable<TerrainChunk>): ZoneGrid {
  const [minX, minY, maxX, maxY] = box;
  const rows = Math.ceil((maxX - minX) / UNIT), cols = Math.ceil((maxY - minY) / UNIT);
  const g: ZoneGrid = {
    box, rows, cols,
    corner: new Float32Array((rows + 1) * (cols + 1)).fill(NaN),
    centre: new Float32Array(rows * cols).fill(NaN),
    water: new Float32Array(rows * cols).fill(NaN),
    hole: new Uint8Array(rows * cols),
    known: new Uint8Array(rows * cols),
  };
  for (const c of chunksOf) {
    // The chunk's first square, on the zone's grid.
    // Chunk corners sit on the world grid of UNIT yards; the zone grid starts at the lattice point at or north-west of
    // the box corner, so every chunk lands on whole squares (no seams where the box edge falls between two points).
    const r0 = Math.floor(maxX / UNIT) - Math.round(c.x / UNIT), c0 = Math.floor(maxY / UNIT) - Math.round(c.y / UNIT);
    if (r0 > rows || c0 > cols || r0 + 8 < 0 || c0 + 8 < 0) continue;
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 8; j++) {
        const r = r0 + i, k = c0 + j;
        if (r >= 0 && r <= rows && k >= 0 && k <= cols) g.corner[r * (cols + 1) + k] = c.heights[i * 17 + j]!;
      }
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        const r = r0 + i, k = c0 + j;
        if (r < 0 || r >= rows || k < 0 || k >= cols) continue;
        const at = r * cols + k;
        g.centre[at] = c.heights[i * 17 + 9 + j]!;
        g.known[at] = 1;
        if (c.holes & (1n << BigInt(i * 8 + j))) g.hole[at] = 1;
        const w = c.water?.[i * 8 + j];
        if (w !== undefined && !Number.isNaN(w)) g.water[at] = w;
      }
  }
  return g;
}

/** How steep a square is (rise over run): the slope of the plane through its four corners. */
export function steepness(g: ZoneGrid, r: number, k: number): number {
  const C = g.cols + 1;
  const a = g.corner[r * C + k]!, b = g.corner[r * C + k + 1]!, c = g.corner[(r + 1) * C + k]!, d = g.corner[(r + 1) * C + k + 1]!;
  return Math.hypot((b + d - a - c) / (2 * UNIT), (c + d - a - b) / (2 * UNIT));
}
