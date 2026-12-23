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
/** Its packs and the walk through them: spawns within PACK_YARDS of each other are one pull, and the group walks from
 *  pack to pack, always to the nearest one left (straight lines; the page adds a share for corridors and stairs). */
const PACK_YARDS = 15;
function packWalk(points: [number, number, number][]): { packs: number; walk: number } | null {
  if (points.length < 2) return null;
  const parent = points.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i]!, b = points[j]!;
      if (Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] - b[2]) * 2) <= PACK_YARDS) parent[find(i)] = find(j);
    }
  const groups = new Map<number, [number, number, number][]>();
  points.forEach((p, i) => { const r = find(i); (groups.get(r) ?? groups.set(r, []).get(r)!).push(p); });
  const centres = [...groups.values()].map((g) => g.reduce((s, p): [number, number, number] => [s[0] + p[0] / g.length, s[1] + p[1] / g.length, s[2] + p[2] / g.length], [0, 0, 0]));
  const left = new Set(centres.keys());
  let at = 0, walk = 0;
  left.delete(0);
  while (left.size) {
    let next = -1, nd = Infinity;
    for (const k of left) { const a = centres[at]!, b = centres[k]!; const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d < nd) { nd = d; next = k; } }
    walk += nd; at = next; left.delete(next);
  }
  return { packs: centres.length, walk: Math.round(walk) };
}
/** A dungeon's entry from its mobs (with how many of each), the lootable objects spawned inside it, and where its mobs
 *  stand (for its packs). */
function entry(list: MobRow[], countOf: (m: MobRow) => number, spawns: [string, number][], points: [number, number, number][] = []): DungeonsFile[string] {
  // Levels: the middle 80% of its kills, so a stray level-1 critter or a level-63 summon doesn't stretch the range.
  const levels = list.flatMap((m) => (m[3] > 0 ? Array<number[]>(Math.max(1, Math.round(countOf(m)))).fill([m[2] || m[3], m[3]]) : [])).sort((x, y) => x[0]! - y[0]!);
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
  const pw = packWalk(points);
  return { lv: [lo, hi], mobs: list.map((m): [number, number] => [m[0], countOf(m)]).filter(([, n]) => n > 0), boxes, ...(pw ?? {}), ...(known ? {} : { few: 1 as const }) };
}
const objectsOn = (map: number): [string, number][] => Object.entries(C.nodes).flatMap(([id, nodes]) => nodes.filter((n) => n[0] === map).map((n): [string, number] => [id, n[5]]));

// Some dungeons are several instances, each its own run: Dire Maul's East, North and West, Stratholme's Live and Undead
// sides, Scarlet Monastery's four wings, Lower and Upper Blackrock Spire (Upper for ten players). AllTheThings files each
// one's creatures under its own section; every spawn inside (1.12's positions) of a creature it files goes to that run,
// and every other spawn, and every chest and node, to the run of the nearest filed spawns.
const AREA_YARDS = 40;
interface Split { file: string; map: number; parts: { start: RegExp; name: string; group?: number }[] }
const SPLITS: Record<string, Split> = {
  'Dire Maul': { file: 'dire maul.lua', map: 429, parts: [
    { start: /DIREMAUL_SUBMAP\(\d+, \w+, \{\s*--[^\n]*\(East\)/, name: 'Dire Maul East' },
    { start: /DIREMAUL_SUBMAP\(\d+, \w+, \{\s*--[^\n]*\(North\)/, name: 'Dire Maul North' },
    { start: /DIREMAUL_SUBMAP\(\d+, \w+, \{\s*--[^\n]*\(West\)/, name: 'Dire Maul West' },
  ] },
  Stratholme: { file: 'stratholme.lua', map: 329, parts: [
    { start: /\bn\(MAIN_GATE, \{/, name: 'Stratholme Live' },
    { start: /\bn\(SERVICE_ENTRANCE, \{/, name: 'Stratholme Undead' },
  ] },
  'Scarlet Monastery': { file: 'scarlet monastery.lua', map: 189, parts: [
    { start: /\bn\(SCARLET_MONASTERY_GRAVEYARD_HEADER, \{/, name: 'Scarlet Monastery Graveyard' },
    { start: /\bn\(SCARLET_MONASTERY_LIBRARY_HEADER, \{/, name: 'Scarlet Monastery Library' },
    { start: /\bn\(SCARLET_MONASTERY_ARMORY_HEADER, \{/, name: 'Scarlet Monastery Armory' },
    { start: /\bn\(SCARLET_MONASTERY_CATHEDRAL_HEADER, \{/, name: 'Scarlet Monastery Cathedral' },
  ] },
  'Blackrock Spire': { file: 'blackrock spire.lua', map: 229, parts: [
    { start: /\bn\(LOWER_BLACKROCK_SPIRE, \{/, name: 'Lower Blackrock Spire' },
    { start: /\bn\(UPPER_BLACKROCK_SPIRE, \{/, name: 'Upper Blackrock Spire', group: 10 },
  ] },
};
function splitRuns(list: MobRow[], split: Split): Map<string, DungeonsFile[string]> | null {
  const file = path.join(STATE, 'src', 'att', '.contrib', '.db', 'forever', 'dungeons & raids', split.file);
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, 'utf8');
  const starts = split.parts.map((p) => ({ ...p, at: text.search(p.start) })).filter((p) => p.at >= 0).sort((x, y) => x.at - y.at);
  if (starts.length < 2) return null;
  const votes = new Map<number, Map<string, number>>();
  starts.forEach((p, i) => {
    const part = text.slice(p.at, starts[i + 1]?.at ?? text.length);
    for (const m of part.matchAll(/\bn\((\d+)|\bcrs?\s*=\s*\{([^}]*)\}|\b(?:cr|creatureID)\s*=\s*(\d+)/g))
      for (const id of m[2] !== undefined ? [...m[2].matchAll(/(\d+)/g)].map((x) => +x[1]!) : [+(m[1] ?? m[3])!]) {
        const v = votes.get(id) ?? new Map<string, number>();
        v.set(p.name, (v.get(p.name) ?? 0) + 1);
        votes.set(id, v);
      }
  });
  const partOf = (id: number): string | undefined => [...(votes.get(id) ?? [])].sort((x, y) => y[1] - x[1])[0]?.[0];
  const spawns = list.flatMap((m) => (C.inside[m[0]] ?? []).filter((p) => p[0] === split.map).map((p) => ({ id: m[0], x: p[1], y: p[2], z: p[3], w: p[4], part: partOf(m[0]) })));
  if (!spawns.some((p) => p.part)) return null;
  // The runs are separate areas of the map: spawns within AREA_YARDS of each other chain into one area, and an area takes
  // the run most of its filed spawns belong to (one with none, the nearest area's).
  const gap = (p: { x: number; y: number; z: number }, x: number, y: number, z: number): number => Math.hypot(p.x - x, p.y - y, (p.z - z) * 2);
  const parent = spawns.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < spawns.length; i++) for (let j = i + 1; j < spawns.length; j++) if (gap(spawns[i]!, spawns[j]!.x, spawns[j]!.y, spawns[j]!.z) <= AREA_YARDS) parent[find(i)] = find(j);
  const tallies = new Map<number, Map<string, number>>();
  spawns.forEach((p, i) => { if (!p.part) return; const t = tallies.get(find(i)) ?? new Map<string, number>(); t.set(p.part, (t.get(p.part) ?? 0) + 1); tallies.set(find(i), t); });
  const areaRun = new Map([...tallies].map(([root, t]) => [root, [...t].sort((x, y) => y[1] - x[1])[0]![0]]));
  const labelled = spawns.map((p, i) => ({ ...p, run: areaRun.get(find(i)) })).filter((p) => p.run);
  const nearest = (x: number, y: number, z: number): string => labelled.reduce((best, p) => (gap(p, x, y, z) < best[0] ? [gap(p, x, y, z), p.run!] as [number, string] : best), [Infinity, labelled[0]!.run!] as [number, string])[1];
  spawns.forEach((p, i) => { p.part = areaRun.get(find(i)) ?? nearest(p.x, p.y, p.z); });
  const counts = new Map<string, Map<number, number>>(), objects = new Map<string, [string, number][]>(), where = new Map<string, [number, number, number][]>();
  for (const p of spawns) {
    const w = p.part ?? nearest(p.x, p.y, p.z), c = counts.get(w) ?? new Map<number, number>();
    c.set(p.id, (c.get(p.id) ?? 0) + p.w); counts.set(w, c);
    (where.get(w) ?? where.set(w, []).get(w)!).push([p.x, p.y, p.z]);
  }
  for (const [id, nodes] of Object.entries(C.nodes)) for (const n of nodes) if (n[0] === split.map) { const w = nearest(n[1], n[2], n[3]); (objects.get(w) ?? objects.set(w, []).get(w)!).push([id, n[5]]); }
  const out = new Map<string, DungeonsFile[string]>();
  for (const p of split.parts) {
    const c = counts.get(p.name);
    if (!c) continue;
    // Mobs with no spawn inside in 1.12 (summoned bosses, Forever's additions) go where AllTheThings files them.
    const listed = list.filter((m) => c.has(m[0]) || (!C.inside[m[0]]?.some((q) => q[0] === split.map) && partOf(m[0]) === p.name));
    const e = entry(listed, (m) => (c.has(m[0]) ? Math.round(c.get(m[0])! * 100) / 100 : Math.max(1, m[7])), objects.get(p.name) ?? [], where.get(p.name) ?? []);
    out.set(p.name, p.group ? { ...e, group: p.group } : e);
  }
  return out;
}

for (const [place, list] of byPlace) {
  const wings = SPLITS[place] ? splitRuns(list, SPLITS[place]!) : null;
  if (wings) { for (const [name, e] of wings) out[name] = e; continue; }
  // Its map: the one most of its mobs spawn on in 1.12 (none for Forever's new dungeons).
  const maps = new Map<number, number>();
  for (const m of list) { const mp = C.creatures[m[0]]?.map; if (mp !== undefined) maps.set(mp, (maps.get(mp) ?? 0) + 1); }
  const map = [...maps].sort((x, y) => y[1] - x[1])[0]?.[0];
  const points = map === undefined ? [] : list.flatMap((m) => (C.inside[m[0]] ?? []).filter((p) => p[0] === map).map((p): [number, number, number] => [p[1], p[2], p[3]]));
  out[place] = entry(list, (m) => Math.max(1, m[7]), map !== undefined ? objectsOn(map) : [], points);
}
writeJson(path.join(OUT, 'dungeons.json'), out);
log(`${Object.keys(out).length} dungeons, ${Object.values(out).reduce((s, d) => s + d.boxes.length, 0)} kinds of lootable object in them`);
