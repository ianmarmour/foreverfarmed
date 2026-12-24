// The game's minimap pictures, for zooming deep into a herb route: public/data/minimap/<map>/<col>_<row>.webp,
// one per 533⅓-yard terrain tile under a zone with herbs. They come from WoW Forever's own client files on wago.tools
// (each tile's minimap texture, listed in the continent's WDT; BLP, decoded by lib/blp.ts) at 512 × 512, about a yard
// a pixel. A tile is converted again only when its file changes.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { NodesFile } from '../shared/types.d.ts';
import { readBlp } from './lib/blp.ts';
import { TILE, readMinimaps } from './lib/terrain.ts';
import { OUT, STATE, fetchRetry, logger, readJson, writeJson } from './lib/util.ts';

const WAGO = 'https://wago.tools';
const log = logger('minimap');
const rawDir = path.join(STATE, 'terrain', 'raw');
const outDir = path.join(OUT, 'minimap');
const nodes = readJson<NodesFile | null>(path.join(OUT, 'nodes.json'), null);
if (!nodes) throw new Error('public/data/nodes.json is missing: run npm run pipeline -- nodes first');
const doneFile = path.join(STATE, 'terrain', 'minimap.json');
const done = readJson<Record<string, number>>(doneFile, {});

let made = 0, kept = 0;
const want = new Set<string>();
for (const m of new Set(Object.values(nodes.zones).map((z) => z.map))) {
  const wdt = path.join(rawDir, `wdt-${m}.bin`);
  if (!fs.existsSync(wdt)) { log(`map ${m}: no WDT (run npm run pipeline -- paths first)`); continue; }
  const tiles = readMinimaps(fs.readFileSync(wdt));
  const boxes = Object.values(nodes.zones).filter((z) => z.map === m).map((z) => z.box);
  fs.mkdirSync(path.join(outDir, String(m)), { recursive: true });
  for (const [col, row, id] of tiles) {
    const xMax = (32 - row) * TILE, yMax = (32 - col) * TILE;
    if (!boxes.some(([minX, minY, maxX, maxY]) => xMax > minX && xMax - TILE < maxX && yMax > minY && yMax - TILE < maxY)) continue;
    const key = `${m}/${col}_${row}`, file = path.join(outDir, `${key}.webp`);
    want.add(key);
    if (done[key] === id && fs.existsSync(file)) { kept++; continue; }
    try {
      const res = await fetchRetry(`${WAGO}/api/casc/${id}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const img = readBlp(Buffer.from(await res.arrayBuffer()));
      await sharp(img.rgba, { raw: { width: img.width, height: img.height, channels: 4 } }).resize(512, 512).webp({ quality: 62 }).toFile(file);
      done[key] = id;
      made++;
    } catch (e) {
      log(`tile ${key} (${id}): ${e instanceof Error ? e.message : e}`);
    }
  }
}
// Tiles no zone needs any more.
for (const key of Object.keys(done)) if (!want.has(key)) { fs.rmSync(path.join(outDir, `${key}.webp`), { force: true }); delete done[key]; }
writeJson(doneFile, done);
log(`${made} tiles converted, ${kept} unchanged`);
