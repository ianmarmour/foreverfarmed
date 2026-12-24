// Checks the published loot data against its sources and prints what looks wrong.
//   node src/pipeline/audit.ts [path to the CMaNGOS dump .sql.gz]
// 1. Forever: every rate on a mob with enough recorded corpses must fit what players saw drop from it.
// 2. Recipes and patterns at 1% or more that no Forever measurement backs.
// 3. With the dump: each 1.12 rate in source/classic.json.gz against the plain row it came from.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { loadClassic } from './lib/classic.ts';
import { OUT, STATE, readJson } from './lib/util.ts';
import { measureSurprise as surprise } from './loot/rates.ts';
import type { Items, MobRow, PoolChunk, Version } from '../shared/types.d.ts';

interface DropMob { buckets?: Record<string, { kills?: number; lootable?: number; opened?: number; items?: Record<string, { drops?: number }> }> }

const MIN_CORPSES = 30;
const SURPRISE = 12; // n·KL(observed ‖ expected) above this is a chance of about 1 in 160,000 or less
const SHOW = 15;

const loot = path.join(OUT, 'loot');
const items = readJson<Items>(path.join(loot, 'items.json'), {});
const mobs = readJson<MobRow[]>(path.join(loot, 'mobs.json'), []);
const version = readJson<Version | null>(path.join(loot, 'version.json'), null);
const dt = readJson<{ mobs: Record<string, DropMob> }>(path.join(STATE, 'src/droptables/shared.json'), { mobs: {} }).mobs;
const questItems = new Set(readJson<{ items: number[] }>(path.join(STATE, 'src/droptables/quest-items.json'), { items: [] }).items);
if (!version || !mobs.length) throw new Error('no loot data: run npm run pipeline -- loot first');

const pools = new Map<number, PoolChunk>();
const pool = (id: number) => {
  const n = id % version.pools;
  if (!pools.has(n)) pools.set(n, readJson<PoolChunk>(path.join(loot, `pool/${n}.json`), {}));
  return pools.get(n)![id];
};
const itemName = (id: number) => items[id]?.[0] ?? `item ${id}`;
const pct = (v: number) => `${+(v * 100).toPrecision(3)}%`;

/* ---------- 1. Forever observations ---------- */
interface Miss { mob: string; item: string; ours: number; seen: number; drops: number; opened: number; s: number }
const high: Miss[] = [];
const low: Miss[] = [];
const missing: Miss[] = [];
let checked = 0;
for (const m of mobs) {
  const rec = dt[m[0]];
  if (!rec) continue;
  let kills = 0, lootable = 0, opened = 0;
  const seen = new Map<number, number>();
  for (const b of Object.values(rec.buckets ?? {})) {
    kills += b.kills ?? 0;
    lootable += b.lootable ?? 0;
    opened += b.opened ?? 0;
    for (const [i, x] of Object.entries(b.items ?? {})) seen.set(+i, (seen.get(+i) ?? 0) + (x.drops ?? 0));
  }
  if (opened < MIN_CORPSES) continue;
  const share = kills > 0 ? Math.min(1, lootable / kills) : 1;
  const entries = pool(m[0])?.l ?? [];
  const listed = new Set(entries.map((e) => e[0]));
  for (const [item, chance, , flags] of entries) {
    if (flags & 3 || questItems.has(item)) continue; // quest-only or rate unknown
    checked++;
    const q = Math.min(1, chance / 100 / share);
    const d = seen.get(item) ?? 0;
    const s = surprise(d, opened, q);
    if (s < SURPRISE) continue;
    const row = { mob: `${m[1]} (${m[0]})`, item: `${itemName(item)} (${item})`, ours: q, seen: d / opened, drops: d, opened, s };
    (d / opened < q ? high : low).push(row);
  }
  for (const [item, d] of seen) {
    if (!listed.has(item) && items[item] && !questItems.has(item) && d >= 3)
      missing.push({ mob: `${m[1]} (${m[0]})`, item: `${itemName(item)} (${item})`, ours: 0, seen: d / opened, drops: d, opened, s: 0 });
  }
}
const table = (rows: Miss[]) => {
  for (const r of rows.slice(0, SHOW))
    console.log(`  ${r.mob.padEnd(34)} ${r.item.padEnd(44)} ours ${pct(r.ours).padStart(7)}  seen ${pct(r.seen).padStart(7)} (${r.drops}/${r.opened})`);
  if (rows.length > SHOW) console.log(`  … and ${rows.length - SHOW} more`);
};
console.log(`\n1. Forever: ${checked} rates on mobs with ${MIN_CORPSES}+ looted corpses`);
console.log(`   ${high.length} far above what players saw:`);
table(high.sort((a, b) => b.s - a.s));
console.log(`   ${low.length} far below what players saw:`);
table(low.sort((a, b) => b.s - a.s));
console.log(`   ${missing.length} items players saw drop 3+ times that the mob's table leaves out:`);
table(missing.sort((a, b) => b.drops - a.drops));

/* ---------- 2. recipes and patterns ---------- */
const recipes: string[] = [];
for (const m of mobs) {
  for (const [item, chance, , flags] of pool(m[0])?.l ?? []) {
    if (items[item]?.[2] !== 'recipe' || chance < 1 || flags & 8) continue;
    recipes.push(`  ${`${m[1]} (${m[0]})`.padEnd(34)} ${`${itemName(item)} (${item})`.padEnd(44)} ${chance}%`);
  }
}
console.log(`\n2. ${recipes.length} recipes or patterns at 1%+ without a Forever measurement:`);
for (const r of recipes.slice(0, SHOW)) console.log(r);
if (recipes.length > SHOW) console.log(`  … and ${recipes.length - SHOW} more`);

/* ---------- 3. 1.12 extract against the dump ---------- */
const dump = process.argv[2];
if (dump) {
  const C = loadClassic();
  // creature id -> item -> chance % of its plain rows (ungrouped, a real item, not a reference)
  const plain = new Map<number, Map<number, number>>();
  const rolls = new Map<number, number[]>(); // creature -> the reference tables it rolls
  const refItems = new Map<number, Set<number>>(); // reference table -> its items and nested references (negative)
  const input = fs.createReadStream(dump).pipe(zlib.createGunzip());
  for await (const line of readline.createInterface({ input, crlfDelay: Infinity })) {
    const ref = line.startsWith('INSERT INTO `reference_loot_template`');
    if (!ref && !line.startsWith('INSERT INTO `creature_loot_template`')) continue;
    for (const r of line.matchAll(/\((\d+),(\d+),(-?[\d.]+),(\d+),(-?\d+),(\d+),/g)) {
      const [entry, item, chance, group, min] = [+r[1]!, +r[2]!, +r[3]!, +r[4]!, +r[5]!];
      if (ref) {
        const t = refItems.get(entry) ?? new Set<number>();
        refItems.set(entry, t.add(min < 0 ? min : item));
        continue;
      }
      if (min < 0) { rolls.set(entry, [...(rolls.get(entry) ?? []), -min]); continue; }
      if (group || chance <= 0) continue;
      const t = plain.get(entry) ?? new Map<number, number>();
      plain.set(entry, t.set(item, (t.get(item) ?? 0) + chance));
    }
  }
  // Items a creature can also get through its references: those rates add to the plain row's.
  const viaRefs = (id: number): Set<number> => {
    const out = new Set<number>();
    const walk = (ref: number, depth: number): void => {
      for (const x of refItems.get(ref) ?? []) if (x < 0) { if (depth < 6) walk(-x, depth + 1); } else out.add(x);
    };
    for (const ref of rolls.get(id) ?? []) walk(ref, 0);
    return out;
  };
  const bad: string[] = [];
  let compared = 0;
  for (const [id, c] of Object.entries(C.creatures)) {
    const t = plain.get(+id);
    if (!t) continue;
    const shared = viaRefs(+id);
    for (const [item, chance] of t) {
      if (shared.has(item)) continue;
      const p = c.loot?.[item]?.[0];
      if (p === undefined) continue;
      compared++;
      const want = Math.min(chance, 100) / 100;
      if (p < want * 0.98 - 1e-4 || p > want * 1.02 + 1e-4)
        bad.push(`  creature ${id} ${`${itemName(item)} (${item})`.padEnd(44)} row ${chance}%  extract ${pct(p)}`);
    }
  }
  console.log(`\n3. 1.12 extract: ${compared} plain rows compared, ${bad.length} off:`);
  for (const r of bad.slice(0, SHOW)) console.log(r);
  if (bad.length > SHOW) console.log(`  … and ${bad.length - SHOW} more`);
}
