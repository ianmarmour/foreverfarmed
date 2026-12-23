// Travel between herb sites over the real terrain, for gathering routes: public/data/paths/<zone>.json.
// The terrain comes from WoW Forever's own client files on wago.tools (lib/terrain.ts); paths follow the rules in
// lib/paths.ts. For each herb site: its nearest other sites by travel time, with the yards ridden and swum, at each
// fall setting (how much health a cliff drop may cost). A zone is worked out again only when a file it reads (its
// terrain tiles; for ore also the placed models near its sites), its sites or the mobs near them change. Files are
// compared by content: a new client build has them downloaded again and checked, not every zone worked out again.
// Raw terrain files stay in state/terrain/raw (not kept on the branches).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { HostileFile, NodesFile, PathsFile, ShapesFile } from '../shared/types.d.ts';
import { zoneFloors, type Floors } from './lib/floors.ts';
import { aggroRadius, classify, danger, safeFall, standAt, traveller } from './lib/paths.ts';
import { TILE, UNIT, readAdt, readWdt, zoneGrid, type TerrainChunk } from './lib/terrain.ts';
import { parseCsv } from './lib/sources.ts';
import { OUT, STATE, fetchRetry, logger, readJson, writeJson } from './lib/util.ts';
import { place, readGroups, readObjFiles, readPlacements, readTriangles, type Placement } from './lib/wmo.ts';

const WAGO = 'https://wago.tools';
const VERSION = 5; // bump when the path rules change, to work every zone out again
const NEAR_MODEL = 30; // yards: a placed model this close to an ore site is read for its floors
const ORE_VERSION = 2; // bump when the cave and model floor rules change, to work every zone's ore paths out again
const FALLS = [0, 0.5, 0.9]; // share of health a drop may cost: none (14.6 yd), half (42 yd), 90% (64 yd)
const RADIUS = 600; // yards of riding searched around each site
// PATHS_ADOPT=<build>: the one-time move to content keys (see below); nothing is worked out.
const ADOPT = process.env.PATHS_ADOPT ?? '';
const NEAREST = 16; // neighbours kept per site
// Each map's WDT (its tile index): the continents' are known; any other map (Forever's own, such as Zephras Isle) is
// looked up in the client's Map table.
const WDT: Record<number, number> = { 0: 775971, 1: 782779 }; // Eastern Kingdoms, Kalimdor
const log = logger('paths');
const dir = path.join(STATE, 'terrain');
const rawDir = path.join(dir, 'raw');
const outDir = path.join(OUT, 'paths');
fs.mkdirSync(rawDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

const nodes = readJson<NodesFile | null>(path.join(OUT, 'nodes.json'), null);
if (!nodes) throw new Error('public/data/nodes.json is missing: run npm run nodes first');
const hostile = readJson<HostileFile | null>(path.join(dir, 'hostile.json'), null);
if (!hostile) throw new Error('state/terrain/hostile.json is missing: run npm run nodes first');

let build = '';
try {
  const res = await fetchRetry(`${WAGO}/api/builds`);
  build = ((await res.json()) as { wowf?: { version: string }[] }).wowf?.[0]?.version ?? '';
} catch (e) {
  log(`builds: ${e instanceof Error ? e.message : e}`);
}

/** A map's WDT file id: a continent's is known, any other comes from the client's Map table (0 if it has none). */
let mapTable: Map<number, number> | null = null;
async function wdtOf(map: number): Promise<number> {
  if (WDT[map]) return WDT[map]!;
  if (!mapTable) {
    mapTable = new Map();
    try {
      const res = await fetchRetry(`${WAGO}/db2/Map/csv${build ? `?build=${build}` : ''}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      for (const r of parseCsv(await res.text())) if (Number(r.WdtFileDataID) > 0) mapTable.set(Number(r.ID), Number(r.WdtFileDataID));
    } catch (e) {
      log(`Map table: ${e instanceof Error ? e.message : e}`);
    }
  }
  return mapTable.get(map) ?? 0;
}

async function file(id: number, name = `${id}.bin`): Promise<Buffer> {
  const f = path.join(rawDir, name);
  if (fs.existsSync(f)) return fs.readFileSync(f);
  const res = await fetchRetry(`${WAGO}/api/casc/${id}`, {}, 8); // patient: thousands of model files, and wago.tools rate-limits
  if (!res.ok) throw new Error(`file ${id}: HTTP ${res.status}`);
  const b = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(f, b);
  return b;
}

// Each continent's tiles; the index is read again when the build changes.
const tilesOf = new Map<number, [number, number, number][]>();
// What each zone was worked out from: every file it read, with its content (sha1). Within a build these are known
// without downloading anything; a new build may have changed any file, so the raw files are fetched again and each
// zone's files compared.
const done = readJson<{ build?: string; zones?: Record<string, string>; inputs?: Record<string, string[]> }>(path.join(dir, 'done.json'), {});
build ||= done.build ?? '';
const sameBuild = done.build === build;
if (!sameBuild && !ADOPT) for (const f of fs.readdirSync(rawDir)) fs.rmSync(path.join(rawDir, f), { force: true });
const zonesDone: Record<string, string> = done.zones ?? {};
const inputsDone: Record<string, string[]> = sameBuild ? (done.inputs ?? {}) : {};
const shaMemo = new Map<string, string>();
async function shaOf(id: number, name: string): Promise<string> {
  let h = shaMemo.get(name);
  if (!h) { h = crypto.createHash('sha1').update(await file(id, name)).digest('hex').slice(0, 16); shaMemo.set(name, h); }
  return `${name}=${h}`;
}

let worked = 0, adopted = 0;
// Placed models (caves, mines, buildings) per map: each tile's obj0 file, read once a map is needed.
const objOf = new Map<number, [number, number, number][]>();
const placedOf = new Map<number, Placement[]>();
const modelTris = new Map<number, Float32Array>(); // WMO root file -> its solid triangles in model yards
async function placements(map: number, tiles: [number, number, number][]): Promise<Placement[]> {
  if (!objOf.has(map)) objOf.set(map, readObjFiles(await file(await wdtOf(map), `wdt-${map}.bin`)));
  const want = new Set(tiles.map(([c, r]) => `${c}/${r}`)), seen = new Set<number>(), out: Placement[] = [];
  for (const [c, r, id] of objOf.get(map)!) {
    if (!want.has(`${c}/${r}`)) continue;
    let list = placedOf.get(id);
    if (!list) { list = readPlacements(await file(id, `${id}.obj0`)); placedOf.set(id, list); }
    for (const p of list) if (!seen.has(p.uid)) { seen.add(p.uid); out.push(p); }
  }
  return out;
}
/** f over every item, at most `limit` at a time, results in order. */
async function inParallel<T, R>(items: T[], limit: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await f(items[i]!); } }));
  return out;
}
/** The placed models an ore zone's paths read: those near its sites (the mines and caves they're in, buildings next to them). */
async function nearSites(map: number, box: [number, number, number, number], tiles: [number, number, number][], sites: (readonly [NodesFile['zones'][string]['sites'][number], number])[]): Promise<Placement[]> {
  const [minX, minY, maxX, maxY] = box;
  const where = sites.map(([[px, py]]) => [maxX - (py / 100) * (maxX - minX), maxY - (px / 100) * (maxY - minY)] as const);
  return (await placements(map, tiles)).filter((p) => where.some(([x, y]) => x > p.box[0] - NEAR_MODEL && x < p.box[3] + NEAR_MODEL && y > p.box[1] - NEAR_MODEL && y < p.box[4] + NEAR_MODEL));
}
/** Every file a zone's paths are worked out from, with its content: the terrain tiles, and for ore the map's tile
 *  index, the tiles' model placements and the models near the sites (each model's root and group files). */
async function inputsOf(map: number, box: [number, number, number, number], tiles: [number, number, number][], sites: Parameters<typeof nearSites>[3], models: boolean): Promise<string[]> {
  const out: string[] = [];
  for (const [, , id] of tiles) out.push(await shaOf(id, `${id}.adt`));
  if (models) {
    out.push(await shaOf(await wdtOf(map), `wdt-${map}.bin`));
    if (!objOf.has(map)) objOf.set(map, readObjFiles(await file(await wdtOf(map), `wdt-${map}.bin`)));
    const want = new Set(tiles.map(([c, r]) => `${c}/${r}`));
    for (const [c, r, id] of objOf.get(map)!) if (want.has(`${c}/${r}`)) out.push(await shaOf(id, `${id}.obj0`));
    const roots = [...new Set((await nearSites(map, box, tiles, sites)).map((p) => p.file))].sort((a, b) => a - b);
    for (const root of roots) {
      out.push(await shaOf(root, `wmo-${root}.bin`));
      for (const g of readGroups(await file(root, `wmo-${root}.bin`))) out.push(await shaOf(g, `wmo-${g}.bin`));
    }
  }
  return out;
}
async function trianglesOf(root: number): Promise<Float32Array> {
  let t = modelTris.get(root);
  if (t) return t;
  const groups = readGroups(await file(root, `wmo-${root}.bin`));
  const parts = await inParallel(groups, 4, async (g) => readTriangles(await file(g, `wmo-${g}.bin`)));
  t = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { t.set(p, o); o += p.length; }
  modelTris.set(root, t);
  return t;
}

// Herb paths ride the terrain; ore paths also go into caves and mines (the models' floors), where many veins are.
const KINDS = [
  { kind: 'h' as const, suffix: '', models: false },
  { kind: 'o' as const, suffix: '.ore', models: true },
];
const started = Date.now(), BUDGET = (Number(process.env.PATHS_MINUTES) || 12) * 60_000;
let left = 0;
// PATHS_ZONES=40,361 works out only those zones (for trying changes); the rest are left as they are.
const only = process.env.PATHS_ZONES ? new Set(process.env.PATHS_ZONES.split(',')) : null;
for (const [zone, z] of Object.entries(nodes.zones)) {
  if (only && !only.has(zone)) continue;
  for (const { kind: nk, suffix, models } of KINDS) {
    const sites = z.sites.map((s, i) => [s, i] as const).filter(([s]) => s[2].some((id) => nodes.types[id]?.[1] === nk));
    const out = path.join(outDir, `${zone}${suffix}.json`), shapesOut = path.join(outDir, `${zone}${suffix}.shapes.json`);
    const doneKey = nk === 'h' ? zone : `${zone}${suffix}`;
    const wdt = sites.length ? await wdtOf(z.map) : 0;
    if (!wdt) { fs.rmSync(out, { force: true }); fs.rmSync(shapesOut, { force: true }); delete zonesDone[doneKey]; continue; }
    if (!tilesOf.has(z.map)) tilesOf.set(z.map, readWdt(await file(wdt, `wdt-${z.map}.bin`)));
    const [minX, minY, maxX, maxY] = z.box;
    const tiles = tilesOf.get(z.map)!.filter(([col, row]) => {
      const xMax = (32 - row) * TILE, yMax = (32 - col) * TILE;
      return xMax > minX && xMax - TILE < maxX && yMax > minY && yMax - TILE < maxY;
    });
    const mobs = hostile[zone] ?? [];
    // Herb sites by position only (as before heights were known); ore sites with their heights, and the model rules.
    const keyOf = (inputs: string[]): string => crypto.createHash('sha1').update(JSON.stringify(nk === 'h'
      ? [VERSION, inputs, tiles, z.box, sites.map(([s]) => s.slice(0, 3)), mobs]
      : [VERSION, ORE_VERSION, inputs, tiles, z.box, sites.map(([s]) => s), mobs])).digest('hex').slice(0, 16);
    const have = fs.existsSync(out) && fs.existsSync(shapesOut);
    if (ADOPT) {
      // One-time move from the old keys (the build's number): a zone worked out for that build keeps its paths,
      // keyed by the files in state/terrain/raw (that build's).
      const old = crypto.createHash('sha1').update(JSON.stringify(nk === 'h'
        ? [VERSION, ADOPT, tiles, z.box, sites.map(([s]) => s.slice(0, 3)), mobs]
        : [VERSION, ORE_VERSION, ADOPT, tiles, z.box, sites.map(([s]) => s), mobs])).digest('hex').slice(0, 16);
      if (process.env.PATHS_DEBUG) console.log(doneKey, have, zonesDone[doneKey], old, tiles.length, sites.length, mobs.length);
      if (have && zonesDone[doneKey] === old) {
        const inputs = await inputsOf(z.map, z.box, tiles, sites, models);
        zonesDone[doneKey] = keyOf(inputs);
        inputsDone[doneKey] = inputs;
        adopted++;
      }
      continue;
    }
    // Within a build a zone's files are known; after a new one they're fetched and compared.
    if (have && zonesDone[doneKey]) {
      const known = inputsDone[doneKey] ?? (await inputsOf(z.map, z.box, tiles, sites, models));
      inputsDone[doneKey] = known;
      if (zonesDone[doneKey] === keyOf(known)) continue;
    }

    // A run works zones out for at most BUDGET; the rest wait for the next run (the hourly job has a time limit).
    if (Date.now() - started > BUDGET) { left++; continue; }
    const t0 = Date.now();
    const inputs = await inputsOf(z.map, z.box, tiles, sites, models);
    const chunks: TerrainChunk[] = [];
    for (const [, , id] of tiles) chunks.push(...readAdt(await file(id, `${id}.adt`)));
    const g = zoneGrid(z.box, chunks);
    let floors: Floors | undefined;
    if (models) {
      // Only the models around the sites (the mines and caves they're in, buildings next to them): the rest of the zone
      // is travelled over the ground as for herbs.
      const placed = await nearSites(z.map, z.box, tiles, sites);
      const worlds = await inParallel(placed, 1, async (p) => place(await trianglesOf(p.file), p));
      floors = zoneFloors(g, worlds);
    }
    const kind = classify(g, floors);
    // Where to stand to gather each site: the floor at its height when known (a vein in a mine), else the easiest
    // ground within reach.
    const stand = sites.map(([[px, py, , h]]) => standAt(g, kind, Math.min(g.rows - 1, Math.floor((py / 100) * g.rows)), Math.min(g.cols - 1, Math.floor((px / 100) * g.cols)), floors, h));
    const siteAt = new Map<number, number[]>();
    stand.forEach((s, i) => { if (s !== null) siteAt.set(s, [...(siteAt.get(s) ?? []), sites[i]![1]]); });
    const targets = new Set(siteAt.keys());
    const go = traveller(g, kind, floors, mobs.length ? danger(g, mobs) : undefined);
    // What a gatherer fights at each site: the mobs whose aggro radius reaches where they stand to gather (dismounted,
    // they come): the health of the ordinary ones, and how many elites.
    const fight: NonNullable<PathsFile['fight']> = {};
    stand.forEach((st, i) => {
      if (st === null || !mobs.length) return;
      const c = st < g.rows * g.cols ? st : floors!.cell[st - g.rows * g.cols]!, r = (c / g.cols) | 0, k = c - r * g.cols;
      let hp = 0, elites = 0;
      for (const [px, py, level, mhp, elite] of mobs)
        if (Math.hypot((py / 100) * g.rows - r - 0.5, (px / 100) * g.cols - k - 0.5) * UNIT <= aggroRadius(level)) { if (elite) elites++; else hp += mhp; }
      if (hp || elites) fight[sites[i]![1]] = [hp, elites];
    });
    const legs: PathsFile['legs'] = FALLS.map(() => ({}));
    const shapes: number[][] = [], shapeId = new Map<string, number>();
    const cells = g.rows * g.cols;
    // A node's square centre in hundredths of a percent of the zone map.
    const at = (i: number): [number, number] => { const c = i < cells ? i : floors!.cell[i - cells]!, r = (c / g.cols) | 0, k = c - r * g.cols; return [Math.round(((k + 0.5) / g.cols) * 10000), Math.round(((r + 0.5) / g.rows) * 10000)]; };
    FALLS.forEach((share, f) => {
      stand.forEach((s, i) => {
        if (s === null) return;
        const { legs: found, prev } = go(s, targets, RADIUS, safeFall(share));
        // The line to each target, cut down to its corners (within a square of the real path), shared when identical.
        const shapeTo = (t: number): number => {
          const pts: [number, number][] = [];
          for (let c = t; c !== -1; c = prev[c]!) { pts.push(at(c)); if (c === s) break; }
          const flat = simplify(pts.reverse(), 4).flat();
          const key = flat.join(',');
          let id = shapeId.get(key);
          if (id === undefined) { id = shapes.length; shapes.push(flat); shapeId.set(key, id); }
          return id;
        };
        const list = [...found]
          .flatMap(([t, l]) => (siteAt.get(t) ?? []).map((j) => [j, Math.round(l.ground), Math.round(l.swim), t, Math.round(l.mob * 10) / 10, Math.round(l.mobHp)] as const))
          .concat((siteAt.get(s) ?? []).filter((j) => j !== sites[i]![1]).map((j) => [j, 0, 0, s, 0, 0] as const)) // sharing the spot
          // swimming is about 2.4 times slower than a mount; a second lost to mobs is 11.2 yards of riding
          .sort((a, b) => a[1] + a[2] * 2.4 + a[4] * 11.2 - (b[1] + b[2] * 2.4 + b[4] * 11.2))
          .slice(0, NEAREST);
        legs[f]![sites[i]![1]] = list.map(([j, gy, sy, t, m, hp]): PathsFile['legs'][number][string][number] => (m ? [j, gy, sy, shapeTo(t), m, hp] : [j, gy, sy, shapeTo(t)]));
      });
    });
    const data: PathsFile = { falls: FALLS, legs, ...(Object.keys(fight).length ? { fight } : {}) };
    writeJson(out, data);
    writeJson(shapesOut, shapes satisfies ShapesFile);
    zonesDone[doneKey] = keyOf(inputs);
    inputsDone[doneKey] = inputs;
    worked++;
    log(`zone ${zone}${suffix}: ${sites.length} sites, ${tiles.length} tiles${floors ? `, ${floors.cell.length} model floor squares` : ''}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
}
writeJson(path.join(dir, 'done.json'), { build: ADOPT || build, zones: zonesDone, inputs: inputsDone });
if (ADOPT) log(`${adopted} zones keep their paths (worked out for build ${ADOPT})`);

/** Douglas-Peucker: keep only the points the line bends at, within tol (same units as the points). */
function simplify(pts: [number, number][], tol: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a]!, [bx, by] = pts[b]!;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let far = -1, farD = tol;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i]!;
      const d = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
      if (d > farD) { farD = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
log(`${worked} zones worked out, ${Object.keys(zonesDone).length} up to date${left ? `, ${left} left for the next run (out of time)` : ''}`);
