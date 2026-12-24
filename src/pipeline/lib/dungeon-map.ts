// A dungeon's solid geometry and its map picture, from WoW Forever's own client files. A dungeon is either one big model
// (its WDT names it: Blackrock Depths) or terrain tiles with models on them (Stratholme). The pictures are the ones the
// game's minimap shows inside: of terrain, one a tile (listed in the WDT); of a model, one for each 128-yard square of
// each of its rooms (the client's WMOMinimapTexture table), two pixels a yard.
import sharp, { type Sharp } from 'sharp';
import { readBlp } from './blp.ts';
import { inParallel, type ClientFiles } from './client.ts';
import { TILE, UNIT, readAdt, readMinimaps, readWdt } from './terrain.ts';
import { place, readGroupBox, readGroups, readObjFiles, readPlacements, readRoot, readTriangles, readWorldModel, type Placement } from './wmo.ts';

/** x, y in world yards: [minX, minY, maxX, maxY] (x runs north, y west). */
export type Area = [number, number, number, number];
const overlaps = (col: number, row: number, [minX, minY, maxX, maxY]: Area): boolean => {
  const north = (32 - row) * TILE, west = (32 - col) * TILE;
  return north > minX && north - TILE < maxX && west > minY && west - TILE < maxY;
};

/** Every solid triangle in (or near) an area of a dungeon's map: arrays of 9 floats a triangle, world yards. */
export async function solidsOf(client: ClientFiles, map: number, area: Area): Promise<Float32Array[]> {
  const wdt = await client.file(await client.wdtOf(map)), models = new Map<number, Float32Array>();
  const trianglesOf = async (root: number): Promise<Float32Array> => {
    let t = models.get(root);
    if (t) return t;
    const parts = await inParallel(readGroups(await client.file(root)), 6, async (g) => readTriangles(await client.file(g)));
    t = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { t.set(p, o); o += p.length; }
    models.set(root, t);
    return t;
  };
  const whole = readWorldModel(wdt);
  if (whole) return [place(await trianglesOf(whole.file), whole)];
  const out: Float32Array[] = [];
  const tiles = readWdt(wdt).filter(([col, row]) => overlaps(col, row, area));
  for (const c of (await inParallel(tiles, 6, async ([, , id]) => readAdt(await client.file(id)))).flat()) {
    // Each 4⅙-yard square of ground: four triangles around its middle, all facing up.
    const v: number[] = [];
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        if (c.holes & (1n << BigInt(i * 8 + j))) continue;
        const x = c.x - i * UNIT, y = c.y - j * UNIT, h = (k: number): number => c.heights[k]!;
        const nw = [x, y, h(i * 17 + j)], ne = [x, y - UNIT, h(i * 17 + j + 1)], sw = [x - UNIT, y, h((i + 1) * 17 + j)], se = [x - UNIT, y - UNIT, h((i + 1) * 17 + j + 1)];
        const middle = [x - UNIT / 2, y - UNIT / 2, h(i * 17 + 9 + j)];
        for (const [a, b] of [[ne, nw], [nw, sw], [sw, se], [se, ne]] as const) v.push(...middle, ...a, ...b);
      }
    out.push(Float32Array.from(v));
  }
  const placed = new Map<number, Placement>();
  for (const list of await inParallel(readObjFiles(wdt).filter(([col, row]) => overlaps(col, row, area)), 6, async ([, , id]) => readPlacements(await client.file(id)))) for (const p of list) placed.set(p.uid, p);
  for (const p of placed.values()) out.push(place(await trianglesOf(p.file), p));
  return out;
}

/** The map picture of an area, north up. For a model only the rooms `used` says yes to are drawn (world box: [minX, minY,
 *  minZ, maxX, maxY, maxZ]), the lowest first. Returns the picture and the pixels a yard. */
export async function pictureOf(client: ClientFiles, map: number, area: Area, used: (box: [number, number, number, number, number, number]) => boolean): Promise<{ image: Sharp; scale: number; pieces: number }> {
  const wdt = await client.file(await client.wdtOf(map)), whole = readWorldModel(wdt);
  const parts: { file: number; x: number; y: number; turn: number; scale: number }[] = []; // north-west corner in the world, clockwise quarter turns
  let scale = 512 / TILE;
  if (!whole) for (const [col, row, file] of readMinimaps(wdt)) { if (overlaps(col, row, area)) parts.push({ file, x: (32 - row) * TILE, y: (32 - col) * TILE, turn: 0, scale }); }
  else {
    scale = 2;
    const { id, groups } = readRoot(await client.file(whole.file));
    // A room's pictures have the model's x to the right and its y up; in the world north is up and west left. The model
    // itself may stand turned about, by quarter turns.
    // And Dire Maul's rooms are saved half turned from the model's own list of them, which the pictures go by.
    const rooms = await inParallel(readGroups(await client.file(whole.file)), 6, async (g) => readGroupBox(await client.file(g)));
    const least = (list: number[][]): number => list.reduce((m, b) => Math.min(m, b[0]!), Infinity), yaw = whole.yaw + (Math.abs(least(rooms) - least(groups)) > 5 ? Math.PI : 0);
    const quarter = Math.round(yaw / (Math.PI / 2)), c = Math.round(Math.cos(yaw)), s = Math.round(Math.sin(yaw));
    const at = (x: number, y: number): [number, number] => [whole.x + c * x - s * y, whole.y + s * x + c * y];
    const rows = await client.rows('WMOMinimapTexture', 'WMOID', id);
    const boxes = groups.map((b) => { const p = at(b[0], b[1]), q = at(b[3], b[4]); return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), b[2], Math.max(p[0], q[0]), Math.max(p[1], q[1]), b[5]] as [number, number, number, number, number, number]; });
    for (const r of rows.filter((r) => boxes[Number(r.GroupNum)] && used(boxes[Number(r.GroupNum)]!)).sort((a, b) => groups[Number(a.GroupNum)]![2] - groups[Number(b.GroupNum)]![2])) {
      const b = groups[Number(r.GroupNum)]!, [x, y] = at(b[0] + Number(r.BlockX) * 128, b[1] + Number(r.BlockY) * 128);
      parts.push({ file: Number(r.FileDataID), x, y, turn: (((3 - quarter) % 4) + 4) % 4, scale });
    }
  }
  const [minX, minY, maxX, maxY] = area, W = Math.round((maxY - minY) * scale), H = Math.round((maxX - minX) * scale);
  const pieces = await inParallel(parts, 6, async (p) => {
    const img = readBlp(await client.file(p.file)), raw = { width: img.width, height: img.height, channels: 4 as const };
    if (!whole) return { data: await sharp(img.rgba, { raw }).resize(512, 512).raw().toBuffer(), width: 512, height: 512, left: Math.round((maxY - p.y) * scale), top: Math.round((maxX - p.x) * scale) };
    // Its corner (the model's least x and y) is the picture's bottom left before turning.
    const { data, info } = await sharp(img.rgba, { raw }).rotate(p.turn * 90).raw().toBuffer({ resolveWithObject: true });
    const east = Math.round((maxY - p.y) * scale), south = Math.round((maxX - p.x) * scale);
    return { data, width: info.width, height: info.height, left: p.turn >= 2 ? east - info.width : east, top: p.turn === 0 || p.turn === 3 ? south - info.height : south };
  });
  // Pasted pixel by pixel: pieces hang over the edges, and an empty (see-through) pixel leaves what's below it.
  const out = Buffer.alloc(W * H * 4);
  for (const p of pieces) {
    if (!p.data.some((v, i) => (i & 3) !== 3 && v)) continue; // a room saved without a picture is black
    for (let y = Math.max(0, -p.top); y < p.height && p.top + y < H; y++)
      for (let x = Math.max(0, -p.left); x < p.width && p.left + x < W; x++) {
        const i = (y * p.width + x) * 4, o = ((p.top + y) * W + p.left + x) * 4, a = p.data[i + 3]!;
        if (!a) continue;
        for (let k = 0; k < 3; k++) out[o + k] = Math.round((p.data[i + k]! * a + out[o + k]! * (255 - a)) / 255);
        out[o + 3] = Math.max(a, out[o + 3]!);
      }
  }
  return { image: sharp(out, { raw: { width: W, height: H, channels: 4 } }), scale, pieces: pieces.length };
}
