// A dungeon's solid geometry and its map picture, from WoW Forever's own client files. A dungeon is either one big model
// (its WDT names it: Blackrock Depths) or terrain tiles with models on them (Stratholme). The pictures are the ones the
// game's minimap shows inside: of terrain, one a tile (listed in the WDT); of a model, one for each 128-yard square of
// each of its rooms (the client's WMOMinimapTexture table), two pixels a yard.
import sharp, { type Sharp } from 'sharp';
import { decodeTexture } from '../pictures/texture.ts';
import { runInBatches } from '../batch.ts';
import type { ClientFiles } from '../client/client-files.ts';
import { type PlacedModel, placeTriangles, readModel, readPlacedModels, readRoomBox, readRoomTriangles, readWholeModel } from '../client/models.ts';
import { SQUARE_YARDS, readTerrain } from '../client/terrain.ts';
import { TILE_YARDS, findTileArea, isOverlapping, readTiles } from '../client/tiles.ts';

/** x, y in world yards: [minX, minY, maxX, maxY] (x runs north, y west). */
export type Area = [number, number, number, number];
const tilesIn = (wdt: Buffer, [south, east, north, west]: Area) => readTiles(wdt).filter((tile) => isOverlapping(findTileArea(tile), { south, east, north, west }));

/** Every solid triangle in (or near) an area of a dungeon's map: arrays of 9 floats a triangle, world yards. */
export async function solidsOf(client: ClientFiles, map: number, area: Area): Promise<Float32Array[]> {
  const wdt = await client.readFile(client.findMapIndex(map)), models = new Map<number, Float32Array>();
  const trianglesOf = async (root: number): Promise<Float32Array> => {
    let t = models.get(root);
    if (t) return t;
    const parts = await runInBatches(readModel(await client.readFile(root)).roomFileIds, 6, async (g) => readRoomTriangles(await client.readFile(g)));
    t = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { t.set(p, o); o += p.length; }
    models.set(root, t);
    return t;
  };
  const whole = readWholeModel(wdt);
  if (whole) return [placeTriangles(await trianglesOf(whole.fileId), whole)];
  const out: Float32Array[] = [];
  const tiles = tilesIn(wdt, area);
  for (const c of (await runInBatches(tiles.filter((t) => t.terrainId), 6, async ({ terrainId }) => readTerrain(await client.readFile(terrainId)))).flat()) {
    // Each 4⅙-yard square of ground: four triangles around its middle, all facing up.
    const v: number[] = [];
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        if (c.isHole[i * 8 + j]) continue;
        const x = c.x - i * SQUARE_YARDS, y = c.y - j * SQUARE_YARDS, h = (k: number): number => c.heights[k]!;
        const nw = [x, y, h(i * 17 + j)], ne = [x, y - SQUARE_YARDS, h(i * 17 + j + 1)], sw = [x - SQUARE_YARDS, y, h((i + 1) * 17 + j)], se = [x - SQUARE_YARDS, y - SQUARE_YARDS, h((i + 1) * 17 + j + 1)];
        const middle = [x - SQUARE_YARDS / 2, y - SQUARE_YARDS / 2, h(i * 17 + 9 + j)];
        for (const [a, b] of [[ne, nw], [nw, sw], [sw, se], [se, ne]] as const) v.push(...middle, ...a, ...b);
      }
    out.push(Float32Array.from(v));
  }
  const placed = new Map<number, PlacedModel>();
  for (const list of await runInBatches(tiles.filter((t) => t.placementsId), 6, async ({ placementsId }) => readPlacedModels(await client.readFile(placementsId)))) for (const p of list) placed.set(p.id, p);
  for (const p of placed.values()) out.push(placeTriangles(await trianglesOf(p.fileId), p));
  return out;
}

/** The map picture of an area, north up: the terrain's, with the rooms `used` says yes to (world box: [minX, minY, minZ,
 *  maxX, maxY, maxZ]) laid over it: first what's out in the open or over
 *  everything (the thorns above Razorfen Kraul), then the lowest first. Returns the picture and the pixels a yard. */
export async function pictureOf(client: ClientFiles, map: number, area: Area, used: (box: [number, number, number, number, number, number]) => boolean): Promise<{ image: Sharp; scale: number; pieces: number }> {
  const wdt = await client.readFile(client.findMapIndex(map)), whole = readWholeModel(wdt), [minX, minY, maxX, maxY] = area;
  // A piece: its picture's file, the four corners of its square in the world, and where in the picture (0 to 1 across and
  // down, or in pixels at two a yard for a room) a place in the world is.
  interface Piece { file: number; box: Area; at: (x: number, y: number, w: number, h: number) => [number, number] }
  const ground: Piece[] = [], rooms: (Piece & { low: number })[] = [];
  if (!whole) for (const tile of tilesIn(wdt, area)) if (tile.terrainId && tile.pictureId) {
    const { north, west, south, east } = findTileArea(tile);
    ground.push({ file: tile.pictureId, box: [south, east, north, west], at: (x, y, w, h) => [((west - y) / TILE_YARDS) * w, ((north - x) / TILE_YARDS) * h] });
  }
  const placed = new Map<number, PlacedModel>();
  if (whole) placed.set(whole.id, whole);
  else for (const list of await runInBatches(tilesIn(wdt, area).filter((t) => t.placementsId), 6, async ({ placementsId }) => readPlacedModels(await client.readFile(placementsId)))) for (const p of list) placed.set(p.id, p);
  for (const p of placed.values()) {
    const { id, rooms: parts, roomFileIds } = readModel(await client.readFile(p.fileId)), groups = parts.map(({ box: b }) => [b.south, b.east, b.bottom, b.north, b.west, b.top] as const), open = parts.map((part) => part.isOutdoor), rows = (await client.findRows('WMOMinimapTexture', 'WMOID', id)).filter((r) => groups[Number(r.GroupNum)]);
    if (!rows.length) continue;
    // A room's pictures have the model's x to the right and its y up, two pixels a yard; the model stands turned about.
    // And Dire Maul's rooms are saved half turned from the model's own list of them, which the pictures go by.
    const saved = whole ? await runInBatches(roomFileIds, 6, async (g) => readRoomBox(await client.readFile(g))) : parts.map((part) => part.box);
    const least = (list: readonly { south: number }[]): number => list.reduce((m, b) => Math.min(m, b.south), Infinity), yaw = p.turn + (Math.abs(least(saved) - least(parts.map((part) => part.box))) > 5 ? Math.PI : 0);
    const c = Math.cos(yaw), s = Math.sin(yaw), at = (x: number, y: number): [number, number] => [p.x + c * x - s * y, p.y + s * x + c * y];
    const boxOf = (x0: number, y0: number, x1: number, y1: number): Area => { const q = [at(x0, y0), at(x1, y0), at(x0, y1), at(x1, y1)], xs = q.map((v) => v[0]), ys = q.map((v) => v[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
    const cover = groups.map((b, i) => open[i]! || groups.filter((o) => { const x = (o[0] + o[3]) / 2, y = (o[1] + o[4]) / 2; return x > b[0] && x < b[3] && y > b[1] && y < b[4]; }).length > groups.length / 2);
    for (const r of rows) {
      const b = groups[Number(r.GroupNum)]!, [x0, y0, x1, y1] = boxOf(b[0], b[1], b[3], b[4]);
      if (!used([x0, y0, p.z + b[2], x1, y1, p.z + b[5]])) continue;
      const left = b[0] + Number(r.BlockX) * 128, bottom = b[1] + Number(r.BlockY) * 128;
      rooms.push({ file: Number(r.FileDataID), low: cover[Number(r.GroupNum)] ? -Infinity : p.z + b[2], box: boxOf(left, bottom, left + 128, bottom + 128),
        at: (x, y, _, h) => { const dx = x - p.x, dy = y - p.y; return [(c * dx + s * dy - left) * 2, h - (c * dy - s * dx - bottom) * 2]; } });
    }
  }
  rooms.sort((a, b) => (a.low === b.low ? 0 : a.low - b.low));
  const scale = rooms.length ? 2 : 512 / TILE_YARDS, W = Math.round((maxY - minY) * scale), H = Math.round((maxX - minX) * scale), out = Buffer.alloc(W * H * 4), all = [...ground, ...rooms];
  const pictures = await runInBatches(all, 6, async (p) => decodeTexture(await client.readFile(p.file)));
  // Where a tile has no ground its picture is one flat gray.
  for (const { rgba } of pictures.slice(0, ground.length)) for (let i = 0; i < rgba.length; i += 4) if (rgba[i] === 112 && rgba[i + 1] === 113 && rgba[i + 2] === 112) rgba[i + 3] = 0;
  // Pixel by pixel: where it is in the world, and so in the piece's picture (between its four nearest pixels). An empty
  // (see-through) one leaves what's below it.
  all.forEach((p, k) => {
    const { rgba, width: w, height: h } = pictures[k]!;
    if (!rgba.some((v, i) => (i & 3) !== 3 && v)) return; // a room saved without a picture is black
    const x0 = Math.max(0, Math.floor((maxY - p.box[3]) * scale)), x1 = Math.min(W, Math.ceil((maxY - p.box[1]) * scale)), y0 = Math.max(0, Math.floor((maxX - p.box[2]) * scale)), y1 = Math.min(H, Math.ceil((maxX - p.box[0]) * scale));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const [u, v] = p.at(maxX - (y + 0.5) / scale, maxY - (x + 0.5) / scale, w, h);
        if (u < 0 || v < 0 || u >= w || v >= h) continue;
        const fu = Math.max(0, u - 0.5), fv = Math.max(0, v - 0.5), iu = Math.floor(fu), iv = Math.floor(fv), ru = fu - iu, rv = fv - iv, ju = Math.min(w - 1, iu + 1), jv = Math.min(h - 1, iv + 1);
        let r = 0, g = 0, b = 0, a = 0;
        for (const [px, py, share] of [[iu, iv, (1 - ru) * (1 - rv)], [ju, iv, ru * (1 - rv)], [iu, jv, (1 - ru) * rv], [ju, jv, ru * rv]] as const) {
          const i = (py * w + px) * 4, t = share * rgba[i + 3]!;
          r += rgba[i]! * t; g += rgba[i + 1]! * t; b += rgba[i + 2]! * t; a += t;
        }
        if (a < 1) continue;
        const o = (y * W + x) * 4, under = 1 - a / 255;
        out[o] = Math.round(r / 255 + out[o]! * under); out[o + 1] = Math.round(g / 255 + out[o + 1]! * under); out[o + 2] = Math.round(b / 255 + out[o + 2]! * under);
        out[o + 3] = Math.max(Math.round(a), out[o + 3]!);
      }
  });
  return { image: sharp(out, { raw: { width: W, height: H, channels: 4 } }), scale, pieces: all.length };
}
