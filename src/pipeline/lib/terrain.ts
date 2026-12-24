// A zone's terrain on one grid, for the paths step.
import { SQUARE_YARDS, type TerrainBlock } from '../client/terrain.ts';

export const UNIT = SQUARE_YARDS;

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

export function zoneGrid(box: [number, number, number, number], chunksOf: Iterable<TerrainBlock>): ZoneGrid {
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
        if (c.isHole[i * 8 + j]) g.hole[at] = 1;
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
