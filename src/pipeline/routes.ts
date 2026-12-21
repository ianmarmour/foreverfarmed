// Herb loops worked out ahead of time (beta): public/data/routes/index.json (what the Herbing board shows) and
// public/data/routes/<zone>.json (the loops' lines, loaded when one is opened). The same route finder the page used
// (src/web/routes.ts) runs here for every zone and every combination of the page's settings: travel speed, fall
// setting and a herbalism skill step. Loops are chosen at reference prices, the median over every auction house; the
// page prices them at its own house from what a lap yields. Worked out again when the herb sites, the paths or the
// route finder change, and once a week for prices.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { HouseFile, Items, Maps, NodesFile, PathsFile, RouteLines, RoutesIndex, RouteSummary, ShapesFile } from '../shared/types.d.ts';
import { bestRoute } from './lib/routes.ts';
import { OUT, ROOT, STATE, logger, readJson, writeJson } from './lib/util.ts';

const SPEEDS = [7, 9.8, 11.2, 14]; // walking, travel form, mount, epic mount (yards a second)
const FALLS = ['None', 'Half Health', '90% of Health']; // the paths files' fall settings, in order
const SKILLS = [150, 200, 225, 250, 275, 300];
const WEEK = 7 * 86400;
const AH_CUT = 0.95;
const log = logger('routes');
const outDir = path.join(OUT, 'routes');
fs.mkdirSync(outDir, { recursive: true });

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
const indexFile = path.join(outDir, 'index.json');
const old = readJson<RoutesIndex | null>(indexFile, null);
const code = ['src/pipeline/lib/routes.ts', 'src/pipeline/routes.ts'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('');
const doneFile = path.join(STATE, 'terrain', 'routes.json');
const done = readJson<Record<string, string>>(doneFile, {});
const stale = !old || now - old.built > WEEK; // prices: once a week
const index: RoutesIndex = { built: stale ? now : old!.built, speeds: SPEEDS, falls: FALLS, skills: SKILLS, zones: {} };

let worked = 0;
for (const [zone, z] of Object.entries(nodes.zones)) {
  const pathsFile = path.join(OUT, 'paths', `${zone}.json`), shapesFile = path.join(OUT, 'paths', `${zone}.shapes.json`);
  const name = maps[zone]?.[1];
  if (!name || !fs.existsSync(pathsFile) || !fs.existsSync(shapesFile)) continue;
  const key = crypto.createHash('sha1').update(code).update(JSON.stringify(z)).update(fs.readFileSync(pathsFile)).update(JSON.stringify(SKILLS)).digest('hex').slice(0, 16);
  const file = path.join(outDir, `${zone}.json`);
  if (!stale && done[zone] === key && old?.zones[zone] && fs.existsSync(file)) { index.zones[zone] = old.zones[zone]!; continue; }
  const t0 = Date.now();
  const paths = readJson<PathsFile>(pathsFile, { falls: [], legs: [] });
  const shapes = readJson<ShapesFile>(shapesFile, []);
  const combos: number[] = [], loops: RouteSummary[] = [], lines: RouteLines = [], seen = new Map<string, number>();
  SPEEDS.forEach((speed, s) => FALLS.forEach((_, f) => SKILLS.forEach((skill) => {
    // Each stop: 2 s to gather, then 3 s to summon a mount again, or a global cooldown back into travel form.
    const stopSecs = 2 + (speed >= 11 ? 3 : speed > 7 ? 1.5 : 0);
    const r = bestRoute({ zone: z, types: nodes.types, paths, shapes, valueOf, polishMs: 120 }, { skill, speed, fall: f, stopSecs });
    if (!r || r.perHour <= 0) { combos.push(-1); return; }
    const sig = `${speed}|${r.order.join(',')}`;
    let at = seen.get(sig);
    if (at === undefined) {
      at = loops.length;
      seen.set(sig, at);
      const laps = 3600 / r.lapSecs;
      const top = Math.max(...r.order.flatMap((i) => z.sites[i]![2].map((id) => (nodes.types[id]?.[1] === 'h' ? nodes.types[id]![2] : 0))));
      loops.push([Math.round(r.lapSecs), Math.round(r.rideSecs), r.order.length, +r.nodesPerLap.toFixed(2), top, r.items.map(([item, u]): [number, number] => [item, +(u / laps).toFixed(3)])]);
      lines.push(r.legs.map((l): [number, number, number, number[]] => [l.site, +l.stop.toFixed(1), +l.secs.toFixed(1), l.line]));
    }
    combos.push(at);
    void s;
  })));
  index.zones[zone] = { name, combos, loops };
  writeJson(file, lines);
  done[zone] = key;
  worked++;
  log(`zone ${zone} ${name}: ${loops.length} different loops for ${combos.length} settings, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
writeJson(indexFile, index);
writeJson(doneFile, done);
log(`${worked} zones worked out, ${Object.keys(index.zones).length} in all${stale ? ' (prices refreshed)' : ''}`);
