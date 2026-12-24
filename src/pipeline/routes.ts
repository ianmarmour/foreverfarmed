// Herb and mining loops worked out ahead of time: public/data/routes/index.json (what the Herbing board shows) and
// public/data/routes/<zone>.json (the loops' lines, loaded when one is opened); the same for ore veins under
// public/data/routes/ore/ (the Mining board). The same route finder the page used
// (src/web/routes.ts) runs here for every zone and every combination of the page's settings: travel speed, fall
// setting, a herbalism skill step, and layering off or on. Loops are chosen at reference prices, the median over every auction house; the
// page prices them at its own house from what a lap yields. Worked out again when the herb sites, the paths or the
// route finder change, and once a week for prices.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { HouseFile, Items, Maps, NodesFile, PathsFile, RouteLines, RoutesIndex, RouteSummary, ShapesFile } from '../shared/types.d.ts';
import { REF_DPS } from './lib/paths.ts';
import { bestRoute, SIGHT, type RouteInput } from './lib/routes.ts';
import { OUT, ROOT, STATE, logger, readJson, writeJson } from './lib/util.ts';

const SPEEDS = [7, 9.8, 11.2, 14]; // walking, travel form, mount, epic mount (yards a second)
const FALLS = ['None', 'Half Health', '90% of Health']; // the paths files' fall settings, in order
const SKILLS = [150, 200, 225, 250, 275, 300];
// Layer swaps an hour the loops are worked out for: none, and the most there can be (the page works out
// an hour of both at its own Layer Swaps setting, and shows the better one).
const HOPS = [0, 10];
// Mining's steps: where each ore opens up (Tin 65, Iron 125, Mithril 175, Truesilver 230, Small Thorium 245, Rich 275).
const ORE_SKILLS = [65, 125, 175, 230, 245, 275, 300];
const GATHER = 2; // seconds: Forever's Herb Gathering and Mining (one swing) casts
const DPS = REF_DPS; // damage a second the loops are worked out at, as the paths' fights on the way (the page rescales the fights to its own setting)
const WEEK = 7 * 86400;
const AH_CUT = 0.95;
const log = logger('routes');
const baseDir = path.join(OUT, 'routes');

const nodes = readJson<NodesFile | null>(path.join(OUT, 'nodes.json'), null);
const maps = readJson<Maps>(path.join(OUT, 'maps.json'), {});
const items = readJson<Items>(path.join(OUT, 'loot/items.json'), {});
if (!nodes) throw new Error('public/data/nodes.json is missing: run npm run nodes first');

// Reference price of an item: the median over the houses of what a unit earns (the page's rule: what units really
// sold for after the AH cut, or the vendor price when that pays more).
const houses = fs.readdirSync(path.join(OUT, 'h')).filter((f) => f.endsWith('.json')).map((f) => readJson<HouseFile | null>(path.join(OUT, 'h', f), null)).filter((h): h is HouseFile => !!h);
const per = new Map<number, number[]>();
for (const h of houses)
  for (const r of h.rows) {
    const [id, price, , , , sold, gold] = r as unknown as [number, number | null, number | null, number, number | null, number, number];
    if (!price || sold < 5) continue;
    (per.get(id) ?? per.set(id, []).get(id)!).push(Math.min(price, gold / sold) * AH_CUT);
  }
const valueOf = (id: number): number => {
  const v = per.get(id), sell = items[id]?.[4] ?? 0;
  if (!v?.length || items[id]?.[5] === 'v') return sell;
  return Math.max(sell, [...v].sort((a, b) => a - b)[v.length >> 1]!);
};

const now = Math.floor(Date.now() / 1000);
const code = ['src/pipeline/lib/routes.ts', 'src/pipeline/routes.ts', 'src/web/picks.ts'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('');
const doneFile = path.join(STATE, 'terrain', 'routes.json');
const started = Date.now(), BUDGET = (Number(process.env.ROUTES_MINUTES) || 12) * 60_000;
let left = 0;
// ROUTES_ZONES=40,361 works out only those zones (for trying changes, or a share of them, several at once); the rest are
// left as they are (then once without it, for any zone lost when two saved the index at the same moment).
const only = process.env.ROUTES_ZONES ? new Set(process.env.ROUTES_ZONES.split(',')) : null;
const done = readJson<Record<string, string>>(doneFile, {}), did: Record<string, string> = {};

for (const { kind, skills, pathSuffix, dir, label } of [
  { kind: 'h' as const, skills: SKILLS, pathSuffix: '', dir: baseDir, label: '' },
  { kind: 'o' as const, skills: ORE_SKILLS, pathSuffix: '.ore', dir: path.join(baseDir, 'ore'), label: 'ore ' },
]) {
  fs.mkdirSync(dir, { recursive: true });
  const indexFile = path.join(dir, 'index.json');
  const was = readJson<RoutesIndex | null>(indexFile, null), old = was?.sight === SIGHT ? was : null; // another sight, or a file from before it: all worked out again
  const stale = !old || now - old.built > WEEK; // prices: once a week
  const index: RoutesIndex = { built: stale ? now : old!.built, sight: SIGHT, hops: HOPS, speeds: SPEEDS, falls: FALLS, skills, dps: DPS, types: {}, zones: {} };
  let worked = 0;
  for (const [zone, z] of Object.entries(nodes.zones)) {
    const pathsFile = path.join(OUT, 'paths', `${zone}${pathSuffix}.json`), shapesFile = path.join(OUT, 'paths', `${zone}${pathSuffix}.shapes.json`);
    const name = maps[zone]?.[1];
    if (!name || !fs.existsSync(pathsFile) || !fs.existsSync(shapesFile)) continue;
    const doneKey = `${label}${zone}`;
    // What this kind's loops are worked out from (herb yields don't touch the ore loops, nor ore the herbs').
    const ids = [...new Set(z.sites.flatMap((s) => s[2]))].filter((id) => nodes.types[id]?.[1] === kind).sort((a, b) => a - b), mine = new Set(ids);
    const key = crypto.createHash('sha1').update(code).update(JSON.stringify([z.box, z.sites.map((s) => (s[2].some((id) => mine.has(id)) ? s : 0)), ids.map((id) => [z.up[id], z.pools?.[id], nodes.types[id]])])).update(fs.readFileSync(pathsFile)).update(JSON.stringify(skills)).digest('hex').slice(0, 16);
    const file = path.join(dir, `${zone}.json`);
    if (only && !only.has(zone)) continue;
    if (!stale && done[doneKey] === key && old?.zones[zone] && fs.existsSync(file)) { index.zones[zone] = old.zones[zone]!; continue; }
    // A run works zones out for at most BUDGET (the hourly job has a time limit): past it, a zone keeps its loops
    // from before if it has any, and waits for the next run.
    if (Date.now() - started > BUDGET) { left++; if (old?.zones[zone] && fs.existsSync(file)) index.zones[zone] = old.zones[zone]!; continue; }
    const t0 = Date.now();
    const paths = readJson<PathsFile>(pathsFile, { falls: [], legs: [] });
    const shapes = readJson<ShapesFile>(shapesFile, []);
    const combos: number[] = [], loops: RouteSummary[] = [], lines: RouteLines = [], seen = new Map<string, number>();
    // Each setting's winner seeds the search for the settings that can ride it too (layering on, a higher skill).
    const won = new Map<string, number[]>(), ways: RouteInput['ways'] = new Map(), same = new Map<string, number>();
    HOPS.forEach((hops, h) => SPEEDS.forEach((speed) => FALLS.forEach((_, f) => skills.forEach((skill, k) => {
      // A skill step that opens nothing new here has the loop of the one before.
      const as = `${hops}|${speed}|${f}|${ids.filter((id) => nodes.types[id]![2] <= skill)}`, twin = same.get(as);
      if (twin !== undefined) { const w = won.get(`${h}|${speed}|${f}|${k - 1}`); if (w) won.set(`${h}|${speed}|${f}|${k}`, w); combos.push(twin); return; }
      const tries = [won.get(`0|${speed}|${f}|${k}`), won.get(`${h}|${speed}|${f}|${k - 1}`)].filter((t): t is number[] => !!t);
      // Each stop: gathering (2 s, or 2 s a swing at a vein), then 3 s to summon a mount again, or a global cooldown back
      // into travel form.
      const remountSecs = speed >= 11 ? 3 : speed > 7 ? 1.5 : 0;
      const r = bestRoute({ zone: z, types: nodes.types, paths, shapes, valueOf, tries, ways }, { kind, skill, speed, fall: f, gatherSecs: GATHER, remountSecs, dps: DPS, hops });
      if (!r || r.perHour <= 0) { same.set(as, -1); combos.push(-1); return; }
      won.set(`${h}|${speed}|${f}|${k}`, r.order);
      // Settings that end on the same loop share it: the same lap, yields and lines (a loop's yields change with the
      // skill and its times with the fall setting, so only an exact match is shared).
      const top = Math.max(...r.seen.flatMap((i) => z.sites[i]![2].map((id) => (nodes.types[id]?.[1] === kind ? nodes.types[id]![2] : 0))));
      const summary: RouteSummary = [Math.round(r.rideSecs), r.seen.length, top, Math.round(r.roadHp), r.pools.map(([id, up, on, hp, aside]) => [id, +up.toFixed(2), +on.toFixed(3), Math.round(hp), +aside.toFixed(1)])];
      const drawn: RouteLines[number] = [r.seen, r.legs.map((l) => [l.site, +l.stop.toFixed(1), +l.secs.toFixed(1), l.line])];
      const sig = crypto.createHash('sha1').update(JSON.stringify([summary, drawn])).digest('hex');
      let at = seen.get(sig);
      if (at === undefined) {
        at = loops.length;
        seen.set(sig, at);
        loops.push(summary);
        lines.push(drawn);
      }
      same.set(as, at);
      combos.push(at);
    }))));
    index.zones[zone] = { name, combos, loops };
    writeJson(file, lines);
    did[doneKey] = key;
    worked++;
    log(`${label}zone ${zone} ${name}: ${loops.length} different loops for ${combos.length} settings, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  // The others, as they are by now: another process may have worked them out.
  const latest = only ? readJson<RoutesIndex | null>(indexFile, null) : null;
  if (latest?.sight === SIGHT) index.zones = Object.fromEntries(Object.keys(nodes.zones).flatMap((z) => { const v = index.zones[z] ?? latest.zones[z]; return v ? [[z, v]] : []; }));
  for (const z of Object.values(index.zones)) for (const l of z.loops) for (const [id] of l[4]) { const t = nodes.types[id]; if (t) index.types[id] = [t[3], t[4], t[5]]; }
  writeJson(indexFile, index);
  log(`${label}${worked} zones worked out, ${Object.keys(index.zones).length} in all${stale ? ' (prices refreshed)' : ''}${left ? `, ${left} left for the next run (out of time)` : ''}`);
  left = 0;
}
writeJson(doneFile, { ...readJson<Record<string, string>>(doneFile, {}), ...did });
