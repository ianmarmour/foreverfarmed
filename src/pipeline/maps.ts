// Zone map images for the mob drawer's spawn map (public/data/maps/<uiMap>.webp + public/data/maps.json), drawn from
// WoW Forever's own client: the UiMap tables on wago.tools say which tiles make up each zone's map and which zone
// (area) ids it shows, and the tiles themselves are BLP textures from the same client files. Tiles are downloaded
// once (state/maps/raw) and a map is drawn again only when its tiles change.
import fs from 'node:fs';
import path from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import type { Maps } from '../shared/types.d.ts';
import { readBlp } from './lib/blp.ts';
import { parseCsv, type CsvRow } from './lib/sources.ts';
import { OUT, STATE, fetchRetry, logger, readJson, sleep, writeJson } from './lib/util.ts';

const WAGO = 'https://wago.tools';
const TILE = 256;
const MAP_W = 1002; // the visible part of a zone map, in tile pixels (the tile grid is a little larger)
const MAP_H = 668;
const WIDTH = 520; // the image's width on the site
const REFRESH = 7 * 86400e3; // the tables are downloaded again once a week
const log = logger('maps');
const dir = path.join(STATE, 'maps');
const rawDir = path.join(dir, 'raw');
const outDir = path.join(OUT, 'maps');
fs.mkdirSync(rawDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

async function table(name: string, build: string): Promise<CsvRow[]> {
  const file = path.join(dir, `${name}.csv`);
  const fresh = fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < REFRESH;
  if (!fresh && build) {
    const res = await fetchRetry(`${WAGO}/db2/${name}/csv?build=${build}`);
    const body = await res.text();
    if (res.ok && body.split('\n', 1)[0]!.split(',').includes('ID')) fs.writeFileSync(file, body);
    else log(`${name}: HTTP ${res.status}, keeping the copy we have`);
  }
  if (!fs.existsSync(file)) throw new Error(`${name}: no table`);
  return parseCsv(fs.readFileSync(file, 'utf8'));
}

async function tile(fdid: string): Promise<Buffer> {
  const file = path.join(rawDir, `${fdid}.blp`);
  if (!fs.existsSync(file)) {
    const res = await fetchRetry(`${WAGO}/api/casc/${fdid}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!res.ok || buf.toString('latin1', 0, 4) !== 'BLP2') throw new Error(`tile ${fdid}: HTTP ${res.status}`);
    fs.writeFileSync(file, buf);
    await sleep(100);
  }
  return fs.readFileSync(file);
}

let build = '';
try {
  const res = await fetchRetry(`${WAGO}/api/builds`);
  build = ((await res.json()) as { wowf?: { version: string }[] }).wowf?.[0]?.version ?? '';
} catch (e) {
  log(`builds: ${e instanceof Error ? e.message : e}`);
}
const [uiMaps, assigns, xArt, tiles, overlays, overlayTiles] = await Promise.all(
  ['UiMap', 'UiMapAssignment', 'UiMapXMapArt', 'UiMapArtTile', 'WorldMapOverlay', 'WorldMapOverlayTile'].map((t) => table(t, build)),
);

// Zones and cities (UiMap type 3) on a continent; each one's area ids are the zones QuestieDB places spawns in.
const zones = new Set(uiMaps!.filter((r) => r.Type === '3' && r.System === '0').map((r) => r.ID!));
const maps: Maps = {};
const nameOf = new Map(uiMaps!.map((r) => [r.ID!, r.Name_lang ?? '']));
for (const a of assigns!) if (zones.has(a.UiMapID!) && +a.AreaID! > 0 && !(a.AreaID! in maps)) maps[a.AreaID!] = [+a.UiMapID!, nameOf.get(a.UiMapID!) ?? ''];

const artOf = new Map(xArt!.filter((r) => r.PhaseID === '0').map((r) => [r.UiMapID!, r.UiMapArtID!]));
const done = readJson<Record<string, string>>(path.join(dir, 'done.json'), {});
let drawn = 0;
for (const ui of new Set(Object.values(maps).map(([u]) => String(u)))) {
  const art = artOf.get(ui);
  const parts = tiles!.filter((t) => t.UiMapArtID === art && t.LayerIndex === '0');
  if (!parts.length) continue;
  // The explored areas (towns, roads, landmarks) are overlays drawn on top: draw them all, as a fully explored map.
  const ovl = overlays!.filter((o) => o.UiMapArtID === art).map((o) => ({ o, t: overlayTiles!.filter((t) => t.WorldMapOverlayID === o.ID && t.LayerIndex === '0') }));
  const key = [...parts.map((t) => `${t.RowIndex}.${t.ColIndex}.${t.FileDataID}`), ...ovl.flatMap(({ o, t }) => t.map((x) => `${o.ID}.${x.FileDataID}`))].sort().join(',');
  const file = path.join(outDir, `${ui}.webp`);
  const hd = path.join(outDir, `${ui}-hd.webp`); // full size, for zooming into a herb route
  if (done[ui] === key && fs.existsSync(file) && fs.existsSync(hd)) continue;
  try {
    const rows = Math.max(...parts.map((t) => +t.RowIndex! + 1)), cols = Math.max(...parts.map((t) => +t.ColIndex! + 1));
    const layers: OverlayOptions[] = [];
    const W = cols * TILE, H = rows * TILE;
    // One tile at (left, top), cut to the texture's size and to the canvas.
    const place = async (fdid: string, left: number, top: number, maxW: number, maxH: number): Promise<void> => {
      const img = readBlp(await tile(fdid));
      const w = Math.min(img.width, maxW, W - left), h = Math.min(img.height, maxH, H - top);
      if (w <= 0 || h <= 0) return;
      const out = Buffer.alloc(w * h * 4);
      for (let y = 0; y < h; y++) out.set(img.rgba.subarray(y * img.width * 4, (y * img.width + w) * 4), y * w * 4);
      layers.push({ input: out, raw: { width: w, height: h, channels: 4 }, left, top });
    };
    for (const t of parts) await place(t.FileDataID!, +t.ColIndex! * TILE, +t.RowIndex! * TILE, TILE, TILE);
    for (const { o, t } of ovl) {
      for (const x of t) {
        const cx = +x.ColIndex! * TILE, cy = +x.RowIndex! * TILE;
        await place(x.FileDataID!, +o.OffsetX! + cx, +o.OffsetY! + cy, +o.TextureWidth! - cx, +o.TextureHeight! - cy);
      }
    }
    const full = await sharp({ create: { width: W, height: H, channels: 4, background: '#000' } }).composite(layers).png().toBuffer();
    const visible = sharp(full).extract({ left: 0, top: 0, width: Math.min(MAP_W, cols * TILE), height: Math.min(MAP_H, rows * TILE) });
    await visible.clone().resize({ width: WIDTH }).webp({ quality: 72 }).toFile(file);
    await visible.clone().webp({ quality: 70 }).toFile(hd);
    done[ui] = key;
    drawn++;
  } catch (e) {
    log(`map ${ui}: ${e instanceof Error ? e.message : e}`);
  }
}
for (const ui of Object.keys(done)) if (!fs.existsSync(path.join(outDir, `${ui}.webp`)) || !fs.existsSync(path.join(outDir, `${ui}-hd.webp`))) delete done[ui];
for (const [area, [ui]] of Object.entries(maps)) if (!done[ui]) delete maps[area];
writeJson(path.join(dir, 'done.json'), done);
writeJson(path.join(OUT, 'maps.json'), maps);
log(`${Object.keys(done).length} zone maps (${drawn} drawn now) for ${Object.keys(maps).length} zones`);
