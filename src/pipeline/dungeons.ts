// Dungeons as farms: public/data/dungeons.json, for the Dungeons tab. Per dungeon: its mobs and how many of each
// (public/data/loot/mobs.json: their loot and value come from there, priced by the page), and what else can be looted
// inside: chests and crates, loot lying on the ground (plans, books, parcels) and herb and ore nodes. Those come from
// the 1.12 tables (every lootable object's spawns, with its map, and its loot table): Forever's new dungeons have none.
import fs from 'node:fs';
import path from 'node:path';
import type { DungeonsFile, MobRow } from '../shared/types.d.ts';
import { loadClassic } from './lib/classic.ts';
import { Sources } from './lib/sources.ts';
import { OUT, STATE, logger, readJson, round, writeJson } from './lib/util.ts';

const log = logger('dungeons');
const C = loadClassic();
const W = await new Sources(path.join(STATE, 'src')).wago();
const mobs = readJson<MobRow[]>(path.join(OUT, 'loot', 'mobs.json'), []);
if (!mobs.length) throw new Error('public/data/loot/mobs.json is missing: run npm run loot first');

// Which objects are herb or ore nodes, and the skill each needs (the client's Lock table, as in nodes.ts).
const lockSkill = new Map<number, ['h' | 'o', number]>();
for (const r of W.Lock)
  for (let j = 0; j < 8; j++) {
    const idx = r[`_Index_${j}`];
    if (r[`Type_${j}`] === '2' && (idx === '2' || idx === '3')) { lockSkill.set(+(r.ID ?? 0), [idx === '2' ? 'h' : 'o', +(r[`Skill_${j}`] ?? 0)]); break; }
  }
const CHEST = /chest|crate|box|coffer|cache|trunk|footlocker|lockbox|strongbox|barrel|sack|basket|stash|urn|reliquary|hoard/i;

const out: DungeonsFile = {};
const byPlace = new Map<string, MobRow[]>();
for (const m of mobs) if (m[6] === 'd' && !(m[10] & 2)) byPlace.set(m[5], [...(byPlace.get(m[5]) ?? []), m]); // not event-only
/** A dungeon's entry from its mobs (with how many of each) and the lootable objects spawned inside it. */
function entry(list: MobRow[], countOf: (m: MobRow) => number, spawns: [string, number][]): DungeonsFile[string] {
  // Levels: the middle 80% of its kills, so a stray level-1 critter or a level-63 summon doesn't stretch the range.
  const levels = list.flatMap((m) => (m[3] > 0 ? Array<number[]>(Math.max(1, countOf(m))).fill([m[2] || m[3], m[3]]) : [])).sort((x, y) => x[0]! - y[0]!);
  const lo = levels[Math.floor(levels.length * 0.1)]?.[0] ?? 0;
  const hi = [...levels].sort((x, y) => x[1]! - y[1]!)[Math.min(levels.length - 1, Math.floor(levels.length * 0.9))]?.[1] ?? 0;
  // Lootable objects. Some spawn points share a pool that keeps only a few up: each counts in part.
  const boxes: DungeonsFile[string]['boxes'] = [];
  const inPool = new Map<number, number>();
  for (const [, pool] of spawns) if (pool) inPool.set(pool, (inPool.get(pool) ?? 0) + 1);
  const count = new Map<string, number>();
  for (const [id, pool] of spawns) {
    const max = pool ? (C.pools[pool]?.[0] ?? 0) : 0;
    count.set(id, (count.get(id) ?? 0) + (pool && max > 0 ? Math.min(1, max / inPool.get(pool)!) : 1));
  }
  for (const [id, n] of count) {
    const o = C.objects[id];
    if (!o) continue;
    // What one opening gives, quest items left out: [item, units].
    const loot = Object.entries(o.loot).filter(([, e]) => e.length < 3).map(([item, e]): [number, number] => [+item, round(e[1], 3)]).filter(([, u]) => u > 0);
    if (!loot.length) continue;
    const lock = lockSkill.get(o.lock);
    const kind = lock?.[1] ? lock[0] : CHEST.test(o.name) ? 'c' : 'g';
    boxes.push([o.name, kind, lock?.[1] ?? 0, round(n, 2), loot]);
  }
  boxes.sort((x, y) => y[3] - x[3]);
  // Forever's new dungeons: only NorgannonDB's sightings (about one of each mob), no 1.12 data to count from.
  const known = list.some((m) => C.creatures[m[0]]);
  return { lv: [lo, hi], mobs: list.map((m): [number, number] => [m[0], countOf(m)]).filter(([, n]) => n > 0), boxes, ...(known ? {} : { few: 1 as const }) };
}
const objectsOn = (map: number): [string, number][] => Object.entries(C.nodes).flatMap(([id, nodes]) => nodes.filter((n) => n[0] === map).map((n): [string, number] => [id, n[5]]));

// Dire Maul is three instances, each its own run: East (Warpwood Quarter), North (Gordok Commons) and West (Capital
// Gardens). AllTheThings files Dire Maul's creatures by wing; every spawn inside (1.12's positions) of a creature it
// files goes to that wing, and every other spawn, and every chest and node, to the wing of the nearest filed spawns.
const DIRE_MAUL = 'Dire Maul', DM_MAP = 429;
function direMaulWings(list: MobRow[]): Map<string, DungeonsFile[string]> | null {
  const file = path.join(STATE, 'src', 'att', '.contrib', '.db', 'forever', 'dungeons & raids', 'dire maul.lua');
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, 'utf8');
  const heads = [...text.matchAll(/DIREMAUL_SUBMAP\(\d+, \w+, \{\s*--[^(\n]*\((East|North|West)\)/g)];
  const votes = new Map<number, Map<string, number>>();
  heads.forEach((h, i) => {
    const part = text.slice(h.index!, heads[i + 1]?.index ?? text.length), wing = h[1]!;
    for (const m of part.matchAll(/\bn\((\d+)|\bcrs?\s*=\s*\{([^}]*)\}|\b(?:cr|creatureID)\s*=\s*(\d+)/g))
      for (const id of m[2] !== undefined ? [...m[2].matchAll(/(\d+)/g)].map((x) => +x[1]!) : [+(m[1] ?? m[3])!]) {
        const v = votes.get(id) ?? new Map<string, number>();
        v.set(wing, (v.get(wing) ?? 0) + 1);
        votes.set(id, v);
      }
  });
  const wingOf = (id: number): string | undefined => [...(votes.get(id) ?? [])].sort((x, y) => y[1] - x[1])[0]?.[0];
  const spawns = list.flatMap((m) => (C.inside[m[0]] ?? []).filter((p) => p[0] === DM_MAP).map((p) => ({ id: m[0], x: p[1], y: p[2], z: p[3], wing: wingOf(m[0]) })));
  const filed = spawns.filter((p) => p.wing);
  if (!filed.length) return null;
  const nearest = (x: number, y: number, z: number): string => {
    const near = filed.map((p) => [Math.hypot(p.x - x, p.y - y, (p.z - z) * 2), p.wing!] as const).sort((p, q) => p[0] - q[0]).slice(0, 5);
    const tally = new Map<string, number>();
    for (const [, w] of near) tally.set(w, (tally.get(w) ?? 0) + 1);
    return [...tally].sort((p, q) => q[1] - p[1])[0]![0];
  };
  const counts = new Map<string, Map<number, number>>(), objects = new Map<string, [string, number][]>();
  for (const p of spawns) { const w = p.wing ?? nearest(p.x, p.y, p.z); const c = counts.get(w) ?? new Map<number, number>(); c.set(p.id, (c.get(p.id) ?? 0) + 1); counts.set(w, c); }
  for (const [id, nodes] of Object.entries(C.nodes)) for (const n of nodes) if (n[0] === DM_MAP) { const w = nearest(n[1], n[2], n[3]); (objects.get(w) ?? objects.set(w, []).get(w)!).push([id, n[5]]); }
  const out = new Map<string, DungeonsFile[string]>();
  for (const wing of ['East', 'North', 'West']) {
    const c = counts.get(wing);
    if (!c) continue;
    // Mobs with no spawn inside in 1.12 (summoned bosses, Forever's additions) go where AllTheThings files them.
    const listed = list.filter((m) => c.has(m[0]) || (!C.inside[m[0]]?.some((p) => p[0] === DM_MAP) && wingOf(m[0]) === wing));
    out.set(`${DIRE_MAUL} ${wing}`, entry(listed, (m) => c.get(m[0]) ?? Math.max(1, m[7]), objects.get(wing) ?? []));
  }
  return out;
}

for (const [place, list] of byPlace) {
  const wings = place === DIRE_MAUL ? direMaulWings(list) : null;
  if (wings) { for (const [name, e] of wings) out[name] = e; continue; }
  // Its map: the one most of its mobs spawn on in 1.12 (none for Forever's new dungeons).
  const maps = new Map<number, number>();
  for (const m of list) { const mp = C.creatures[m[0]]?.map; if (mp !== undefined) maps.set(mp, (maps.get(mp) ?? 0) + 1); }
  const map = [...maps].sort((x, y) => y[1] - x[1])[0]?.[0];
  out[place] = entry(list, (m) => Math.max(1, m[7]), map !== undefined ? objectsOn(map) : []);
}
writeJson(path.join(OUT, 'dungeons.json'), out);
log(`${Object.keys(out).length} dungeons, ${Object.values(out).reduce((s, d) => s + d.boxes.length, 0)} kinds of lootable object in them`);
