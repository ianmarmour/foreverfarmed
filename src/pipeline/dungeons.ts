// Dungeons as farms: public/data/dungeons.json, for the Dungeons tab. Per dungeon: its mobs and how many of each
// (public/data/loot/mobs.json: their loot and value come from there, priced by the page), and what else can be looted
// inside: chests and crates, loot lying on the ground (plans, books, parcels) and herb and ore nodes. Those come from
// the 1.12 tables (every lootable object's spawns, with its map, and its loot table): Forever's new dungeons have none.
import fs from 'node:fs';
import path from 'node:path';
import type { DungeonsFile, MobRow, RealsFile } from '../shared/types.d.ts';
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

// Tarnished Undermine Reals (Forever's currency): AllTheThings' Undermine Trader file lists each dungeon's bosses that
// award one, once a day, and the crates Pix Xizzix in Booty Bay sells for them (the price, and what can be inside).
const REAL = 226404;
const ATT_NAMES: Record<string, string> = { "The Temple of Atal'hakkar": 'Sunken Temple' };
const realBosses = new Map<string, number[]>();
const reals: RealsFile = { real: REAL, crates: [] };
const traderFile = path.join(STATE, 'src', 'att', '.contrib', '.db', 'forever', 'expansion features', 'undermine trader.lua');
if (fs.existsSync(traderFile)) {
  const text = fs.readFileSync(traderFile, 'utf8');
  for (const m of text.matchAll(/inst\(\d+, \{\s*-- ([^\n]+)\n([\s\S]*?)\n\t{5}\}\),/g)) {
    const name = m[1]!.trim(), npcs = [...m[2]!.matchAll(/name\(HEADERS\.NPC, (\d+)\)/g)].map((x) => +x[1]!);
    if (npcs.length) realBosses.set(ATT_NAMES[name] ?? name, npcs);
  }
  for (const m of text.matchAll(/tur\((\d+), i\((\d+), \{[\s\S]*?"itemID",([\s\S]*?)\}\}/g))
    reals.crates.push({ id: +m[2]!, cost: +m[1]!, items: [...m[3]!.matchAll(/(\d+),/g)].map((x) => +x[1]!) });
} else log('no AllTheThings Undermine Trader file: no Reals');
writeJson(path.join(OUT, 'reals.json'), reals);
log(`Reals: ${[...realBosses.values()].reduce((s, l) => s + l.length, 0)} daily bosses in ${realBosses.size} dungeons, ${reals.crates.length} crate(s) for them`);

const out: DungeonsFile = {};
const byPlace = new Map<string, MobRow[]>();
for (const m of mobs) if (m[6] === 'd' && !(m[10] & 2)) byPlace.set(m[5], [...(byPlace.get(m[5]) ?? []), m]); // not event-only
for (const [place, list] of byPlace) {
  // Its map: the one most of its mobs spawn on in 1.12 (none for Forever's new dungeons).
  const maps = new Map<number, number>();
  for (const m of list) { const mp = C.creatures[m[0]]?.map; if (mp !== undefined) maps.set(mp, (maps.get(mp) ?? 0) + 1); }
  const map = [...maps].sort((a, b) => b[1] - a[1])[0]?.[0];
  // Levels: the middle 80% of its kills, so a stray level-1 critter or a level-63 summon doesn't stretch the range.
  const levels = list.flatMap((m) => (m[3] > 0 ? Array<number[]>(Math.max(1, m[7])).fill([m[2] || m[3], m[3]]) : [])).sort((a, b) => a[0]! - b[0]!);
  const lo = levels[Math.floor(levels.length * 0.1)]?.[0] ?? 0;
  const hi = [...levels].sort((a, b) => a[1]! - b[1]!)[Math.min(levels.length - 1, Math.floor(levels.length * 0.9))]?.[1] ?? 0;
  // Lootable objects on its map. Some spawn points share a pool that keeps only a few up: each counts in part.
  const boxes: DungeonsFile[string]['boxes'] = [];
  if (map !== undefined) {
    const spawns: [string, number][] = [];
    for (const [id, nodes] of Object.entries(C.nodes)) for (const n of nodes) if (n[0] === map) spawns.push([id, n[5]]);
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
    boxes.sort((a, b) => b[3] - a[3]);
  }
  // Forever's new dungeons: only NorgannonDB's sightings (about one of each mob), no 1.12 data to count from.
  const known = list.some((m) => C.creatures[m[0]]);
  const daily = realBosses.get(place);
  out[place] = { lv: [lo, hi], mobs: list.map((m) => [m[0], Math.max(1, m[7])]), boxes, ...(daily ? { reals: daily } : {}), ...(known ? {} : { few: 1 as const }) };
}
writeJson(path.join(OUT, 'dungeons.json'), out);
log(`${Object.keys(out).length} dungeons, ${Object.values(out).reduce((s, d) => s + d.boxes.length, 0)} kinds of lootable object in them`);
