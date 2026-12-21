// Travel between herb sites over the real terrain, for gathering routes (beta): public/data/paths/<zone>.json.
// The terrain comes from WoW Forever's own client files on wago.tools (lib/terrain.ts); paths follow the rules in
// lib/paths.ts. For each herb site: its nearest other sites by travel time, with the yards ridden and swum, at each
// fall setting (how much health a cliff drop may cost). A zone is worked out again only when the client build, its
// terrain tiles or its herb sites change; raw terrain files stay in state/terrain/raw (not kept on the branches).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NodesFile, PathsFile } from '../shared/types.d.ts';
import { classify, safeFall, standAt, traveller } from './lib/paths.ts';
import { TILE, readAdt, readWdt, zoneGrid, type TerrainChunk } from './lib/terrain.ts';
import { OUT, STATE, fetchRetry, logger, readJson, writeJson } from './lib/util.ts';

const WAGO = 'https://wago.tools';
const VERSION = 2; // bump when the path rules change, to work every zone out again
const FALLS = [0, 0.5, 0.9]; // share of health a drop may cost: none (14.6 yd), half (42 yd), 90% (64 yd)
const RADIUS = 600; // yards of riding searched around each site
const NEAREST = 16; // neighbours kept per site
const WDT: Record<number, number> = { 0: 775971, 1: 782779 }; // Eastern Kingdoms, Kalimdor
const log = logger('paths');
const dir = path.join(STATE, 'terrain');
const rawDir = path.join(dir, 'raw');
const outDir = path.join(OUT, 'paths');
fs.mkdirSync(rawDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

const nodes = readJson<NodesFile | null>(path.join(OUT, 'nodes.json'), null);
if (!nodes) throw new Error('public/data/nodes.json is missing: run npm run nodes first');

let build = '';
try {
  const res = await fetchRetry(`${WAGO}/api/builds`);
  build = ((await res.json()) as { wowf?: { version: string }[] }).wowf?.[0]?.version ?? '';
} catch (e) {
  log(`builds: ${e instanceof Error ? e.message : e}`);
}

async function file(id: number, name = `${id}.bin`): Promise<Buffer> {
  const f = path.join(rawDir, name);
  if (fs.existsSync(f)) return fs.readFileSync(f);
  const res = await fetchRetry(`${WAGO}/api/casc/${id}`);
  if (!res.ok) throw new Error(`file ${id}: HTTP ${res.status}`);
  const b = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(f, b);
  return b;
}

// Each continent's tiles; the index is read again when the build changes.
const tilesOf = new Map<number, [number, number, number][]>();
const done = readJson<{ build?: string; zones?: Record<string, string> }>(path.join(dir, 'done.json'), {});
if (done.build !== build) for (const m of Object.keys(WDT)) fs.rmSync(path.join(rawDir, `wdt-${m}.bin`), { force: true });
const zonesDone: Record<string, string> = done.zones ?? {};

let worked = 0;
for (const [zone, z] of Object.entries(nodes.zones)) {
  const herb = z.sites.map((s, i) => [s, i] as const).filter(([s]) => s[2].some((id) => nodes.types[id]?.[1] === 'h'));
  const out = path.join(outDir, `${zone}.json`);
  if (!herb.length || !(z.map in WDT)) { fs.rmSync(out, { force: true }); delete zonesDone[zone]; continue; }
  if (!tilesOf.has(z.map)) tilesOf.set(z.map, readWdt(await file(WDT[z.map]!, `wdt-${z.map}.bin`)));
  const [minX, minY, maxX, maxY] = z.box;
  const tiles = tilesOf.get(z.map)!.filter(([col, row]) => {
    const xMax = (32 - row) * TILE, yMax = (32 - col) * TILE;
    return xMax > minX && xMax - TILE < maxX && yMax > minY && yMax - TILE < maxY;
  });
  const key = crypto.createHash('sha1').update(JSON.stringify([VERSION, build, tiles, z.box, herb.map(([s]) => s)])).digest('hex').slice(0, 16);
  if (zonesDone[zone] === key && fs.existsSync(out)) continue;

  const t0 = Date.now();
  const chunks: TerrainChunk[] = [];
  for (const [, , id] of tiles) chunks.push(...readAdt(await file(id, `${id}.adt`)));
  const g = zoneGrid(z.box, chunks);
  const kind = classify(g);
  // Where to stand to gather each herb site (the easiest ground within reach), by square.
  const stand = herb.map(([[px, py]]) => standAt(g, kind, Math.min(g.rows - 1, Math.floor((py / 100) * g.rows)), Math.min(g.cols - 1, Math.floor((px / 100) * g.cols))));
  const siteAt = new Map<number, number[]>();
  stand.forEach((s, i) => { if (s !== null) siteAt.set(s, [...(siteAt.get(s) ?? []), herb[i]![1]]); });
  const targets = new Set(siteAt.keys());
  const go = traveller(g, kind);
  const legs: PathsFile['legs'] = FALLS.map(() => ({}));
  FALLS.forEach((share, f) => {
    stand.forEach((s, i) => {
      if (s === null) return;
      const found = [...go(s, targets, RADIUS, safeFall(share)).legs]
        .flatMap(([t, l]) => (siteAt.get(t) ?? []).map((j): [number, number, number] => [j, Math.round(l.ground), Math.round(l.swim)]))
        .concat((siteAt.get(s) ?? []).filter((j) => j !== herb[i]![1]).map((j): [number, number, number] => [j, 0, 0])) // sharing the square
        .sort((a, b) => a[1] + a[2] * 2.4 - (b[1] + b[2] * 2.4)) // swimming is about 2.4 times slower than a mount
        .slice(0, NEAREST);
      legs[f]![herb[i]![1]] = found;
    });
  });
  const data: PathsFile = { falls: FALLS, legs };
  writeJson(out, data);
  zonesDone[zone] = key;
  worked++;
  log(`zone ${zone}: ${herb.length} herb sites, ${tiles.length} tiles, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
writeJson(path.join(dir, 'done.json'), { build, zones: zonesDone });
log(`${worked} zones worked out, ${Object.keys(zonesDone).length} up to date`);
