// Dungeons as farms: public/data/dungeons.json, for the Dungeons tab (and state/dungeons/spawns.json: where everything
// stands, for dungeon-routes.ts). Per dungeon: its mobs and how many of each
// (public/data/loot/mobs.json: their loot and value come from there, priced by the page), and what else can be looted
// inside: chests and crates, loot lying on the ground (plans, books, parcels) and herb and ore nodes. Those come from
// the 1.12 tables (every lootable object's spawns, with its map, and its loot table): Forever's new dungeons have none.
import fs from 'node:fs';
import path from 'node:path';
import type { DungeonsFile, DungeonSpawns, ItemRow, MobRow, NodesFile, RealsFile, WowheadFile } from '../shared/types.d.ts';
import { attDungeon, type AttDungeon } from './lib/att.ts';
import { loadClassic } from './lib/classic.ts';
import { PINNED, spotsOf } from './lib/pinned.ts';
import { runTimes } from './lib/run-times.ts';
import { Sources } from './lib/sources.ts';
import { ROOT, OUT, STATE, logger, readJson, round, writeJson } from './lib/util.ts';

const log = logger('dungeons');
const C = loadClassic();
const W = await new Sources(path.join(STATE, 'src')).wago();
const mobs = readJson<MobRow[]>(path.join(OUT, 'loot', 'mobs.json'), []);
if (!mobs.length) throw new Error('public/data/loot/mobs.json is missing: run npm run pipeline -- loot first');

const N = readJson<NodesFile>(path.join(OUT, 'nodes.json'), { types: {}, zones: {} }); // what a herb or ore node gives (nodes.ts)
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
// (Some are listed in a dungeon but all stand outside its portal, such as the trolls in the building over Sunken Temple.)
const outside = (id: number): boolean => (C.creatures[id]?.spawns ?? 0) > 0 && !C.inside[id];
for (const m of mobs) if (m[6] === 'd' && !(m[10] & 2) && !outside(m[0])) byPlace.set(m[5], [...(byPlace.get(m[5]) ?? []), m]); // not event-only
const attOf = (place: string): AttDungeon => attDungeon(path.join(STATE, 'src'), place, (id) => (lootedOf(id) >= 100 ? new Set(Object.keys(WH[`npc:${id}`]!.drops!.items).map(Number)) : null));
// Forever's new dungeons have no 1.12 spawns to count. Drop Tables has their kills: every run kills each boss once, so
// a mob's kills over a boss's are how many a run has (a boss recorded less often is one not every run has). Trash is
// recorded far less fully than bosses, which all five players loot: missedTrash is how many times over, measured on
// 1.12's dungeons, whose counts are known. Their mobs have no health either: the typical one of 1.12's dungeon elites within three levels of the dungeon's,
// for trash (three or more in its dungeon) and for one-offs, the bosses; for those Wowhead lists as normal mobs, a
// normal one's. Where source/wowhead.json has a dungeon's bosses, its counts of looted corpses are used instead: thousands
// of each, with missedWowhead measured the same way.
const sources = new Sources(path.join(STATE, 'src')), DT = (await sources.dropTables()).mobs, questie = (await sources.questie()).npc;
/** Attacks no one, or only the other side (a prisoner, a beast, a dwarf at the bar). */
const calm = (id: number): boolean => !!questie.get(id)?.friendlyTo;
const WH = readJson<WowheadFile>(path.join(ROOT, 'source', 'wowhead.json'), {});
const lootedOf = (id: number): number => WH[`npc:${id}`]?.drops?.of ?? 0;
/** Whether a mob drops gear like a boss: some piece on a quarter of its corpses (Bossman Toof, whom AllTheThings doesn't list). */
const items = readJson<Record<string, ItemRow>>(path.join(OUT, 'loot', 'items.json'), {});
const dropsGear = (id: number): boolean => { const d = WH[`npc:${id}`]?.drops; return !!d && d.of >= 200 && Object.entries(d.items).some(([i, [n]]) => n / d.of >= 0.25 && /^(armor|weapon)$/.test(items[i]?.[2] ?? '')); };
/** Wowhead has been read for most of these. */
const covered = (ids: number[]): boolean => ids.filter((id) => lootedOf(id) >= 100).length >= Math.max(3, ids.length * 0.7);
const killsOf = (id: number): number => Object.values(DT[id]?.buckets ?? {}).reduce((s, b) => s + (b.kills ?? 0), 0);
const middle = (a: number[]): number => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
const eliteHp: { level: number; hp: number; boss: boolean }[] = [], normalHp: { level: number; hp: number }[] = [];
for (const m of mobs) {
  const c = C.creatures[m[0]], n = (C.inside[m[0]] ?? []).reduce((s, p) => s + p[4], 0);
  if (m[6] === 'd' && c?.hp && c.level && c.rank === 0 && n >= 3) normalHp.push({ level: c.level, hp: c.hp });
  if (m[6] === 'd' && c?.hp && c.level && c.rank === 1 && (n >= 3 || n === 1)) eliteHp.push({ level: c.level, hp: c.hp, boss: n === 1 });
}
const typicalHp = (level: number, boss: boolean): number => middle(eliteHp.filter((e) => e.boss === boss && Math.abs(e.level - level) <= 3).map((e) => e.hp));
const typicalNormalHp = (level: number): number => middle(normalHp.filter((e) => Math.abs(e.level - level) <= 3).map((e) => e.hp));
const ESTIMATED = 64; // the mob row's flag: its level and health are the dungeon's typical ones
/** Fills in a mob no source has a level for: its level, health and rank (all elites in there), and a boss up once. */
function estimate(m: MobRow, level: number, hp: number, boss: boolean, rank = 1): void {
  if (!m[3] || m[10] & ESTIMATED) { m[2] = m[3] = level; m[10] |= ESTIMATED; }
  const listed = WH[`npc:${m[0]}`]?.rank, normal = listed === 0 && !boss;
  if (!normal) m[4] ||= rank;
  m[15] ||= (normal && typicalNormalHp(level)) || hp;
  if (boss) m[14] ||= 1;
}
function newDungeon(place: string, list: MobRow[], missedTrash: number, missedWowhead: number): DungeonsFile[string] | null {
  const { level, bosses } = attOf(place);
  // A rare is a boss some runs have, looted by all five like one; the others are there every run, if not always killed.
  const rare = new Set(list.filter((m) => m[4] === 2 || m[4] === 4).map((m) => m[0])), here = list.map((m) => m[0]).filter((id) => bosses.includes(id) || (!rare.has(id) && dropsGear(id)));
  const byWowhead = missedWowhead > 0 && covered(here);
  const count = byWowhead ? lootedOf : killsOf, missed = byWowhead ? missedWowhead : missedTrash, once = middle(here.map(count).filter((k) => k > 0));
  if (!level || here.length < 3 || !once) return null;
  const boss = new Set([...here, ...rare]);
  const rows = list.map((m): [number, number] => {
    const n = count(m[0]) / once;
    return [m[0], round(boss.has(m[0]) ? (n >= SURE || (n > 0 && !rare.has(m[0])) ? 1 : n) : n * missed, 2)];
  }).filter(([, n]) => n > 0);
  for (const m of list) estimate(m, level, typicalHp(level, boss.has(m[0])), boss.has(m[0]));
  return { lv: [level, level], mobs: rows, bosses: rows.map(([id]) => id).filter((id) => boss.has(id)), boxes: [], few: 1 };
}

/** How many of a mob stand in a dungeon at once: its spawn points there (one shared by several mobs counts in part). */
const standing = (id: number, map?: number): number => (C.inside[id] ?? []).reduce((s, p) => s + (map === undefined || p[0] === map ? p[4] : 0), 0);
// A 1.12 dungeon's bosses, and how often a run has them. Its bosses: AllTheThings' encounters, rares, and one-off elites.
// One that stands there is killed every run. A rare, or one a script brings (an event, a summons, a boss turning into
// another), is there as often as players record it next to the regular bosses: Jarien, summoned for a quest, next to
// never, and Balnazzar never, as his corpse is Dathrohan's. One that attacks no one is a boss if half the runs kill it,
// and a one-off no one has looted isn't killed at all (a prisoner to free). Returns how many times over its trash is under-recorded.
const SURE = 0.75; // recorded this often next to the regular bosses: every run (the rest is chance)
function settleBosses(name: string, d: DungeonsFile[string]): number {
  const place = Object.keys(SPLITS).find((p) => SPLITS[p]!.parts.some((x) => x.name === name)) ?? name;
  const listed = new Set(attOf(place).bosses);
  const rank = (id: number): number => rowOf.get(id)?.[4] ?? 0;
  const rare = (id: number): boolean => rank(id) === 2 || rank(id) === 4;
  // One whose level this step filled in has a filled-in rank too: that says nothing (and a second run would read its own guess).
  const guessed = (id: number): boolean => { const m = rowOf.get(id); return !m || !m[3] || !!(m[10] & ESTIMATED); };
  const oneOff = (id: number, n: number): boolean => rank(id) >= 1 && !guessed(id) && n <= 1 && standing(id) <= 1;
  // Counted by Wowhead where it has been read (for most of the regular bosses, and the mob itself), else by Drop Tables.
  const regular = d.mobs.filter(([id, n]) => !rare(id) && standing(id) === 1 && (listed.has(id) || oneOff(id, n))).map(([id]) => id);
  const usualBy = (count: (id: number) => number): number => middle(regular.map(count).filter((k) => k > 0));
  const usual = usualBy(killsOf), usualW = covered(regular) ? usualBy(lootedOf) : 0;
  const seen = (id: number): number => (usualW && lootedOf(id) ? lootedOf(id) / usualW : killsOf(id) / usual);
  const bosses = new Set(d.mobs.filter(([id, n]) => listed.has(id) || rare(id) || (oneOff(id, n) && (usual < 5 || (seen(id) <= 2 && (!calm(id) || seen(id) >= 0.5))))).map(([id]) => id));
  if (usual >= 5) d.mobs = d.mobs.filter(([id, n]) => listed.has(id) || !oneOff(id, n) || seen(id) > 0);
  if (usual >= 5) d.mobs = d.mobs.map((m): [number, number] => {
    const [id, n] = m, scripted = !standing(id);
    if (bosses.has(id) ? !rare(id) && !scripted : !scripted) return [id, n];
    if (bosses.has(id)) return [id, seen(id) >= SURE ? Math.min(1, n) : round(Math.min(n, seen(id)), 2)];
    return [id, round(Math.max(n, seen(id)), 2)]; // trash a script brings, in waves
  }).filter(([, n]) => n > 0);
  d.bosses = d.mobs.map(([id]) => id).filter((id) => bosses.has(id));
  const trash = d.mobs.filter(([id]) => !bosses.has(id) && standing(id) > 0);
  const recorded = trash.reduce((s, [id]) => s + killsOf(id), 0) / usual;
  return usual >= 5 && recorded > 0 ? trash.reduce((s, [, n]) => s + n, 0) / recorded : 0;
}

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
/** A lootable object spawned inside: its id, its pool (0: none), where. */
type Thing = [string, number, number, number, number];
const spawned: DungeonSpawns['runs'] = {};
/** A dungeon's entry from its mobs (with how many of each), the lootable objects spawned inside it, and where its mobs
 *  stand (for its packs). */
function entry(name: string, map: number, list: MobRow[], countOf: (m: MobRow) => number, spawns: Thing[] = [], stand: DungeonSpawns['runs'][string]['mobs'] = []): DungeonsFile[string] {
  // Levels: the middle 80% of its kills, so a stray level-1 critter or a level-63 summon doesn't stretch the range.
  const levels = list.flatMap((m) => (m[3] > 0 ? Array<number[]>(Math.max(1, Math.round(countOf(m)))).fill([m[2] || m[3], m[3]]) : [])).sort((x, y) => x[0]! - y[0]!);
  const lo = levels[Math.floor(levels.length * 0.1)]?.[0] ?? 0;
  const hi = [...levels].sort((x, y) => x[1]! - y[1]!)[Math.min(levels.length - 1, Math.floor(levels.length * 0.9))]?.[1] ?? 0;
  // Lootable objects. Some spawn points share a pool that keeps only a few up: each counts in part.
  const boxes: DungeonsFile[string]['boxes'] = [];
  const inPool = new Map<number, number>();
  for (const [, pool] of spawns) if (pool) inPool.set(pool, (inPool.get(pool) ?? 0) + 1);
  const count = new Map<string, number>(), things: DungeonSpawns['runs'][string]['things'] = [];
  for (const [id, pool, x, y, z] of spawns) {
    const max = pool ? (C.pools[pool]?.[0] ?? 0) : 0, share = pool && max > 0 ? Math.min(1, max / inPool.get(pool)!) : 1;
    count.set(id, (count.get(id) ?? 0) + share);
    things.push([+id, x, y, z, round(share, 3)]);
  }
  for (const [id, n] of count) {
    const o = C.objects[id];
    if (!o) continue;
    const lock = lockSkill.get(o.lock), node = lock?.[1] ? N.types[id] : undefined;
    // What one opening (a picked herb, a vein mined out) gives, quest items left out: [item, units].
    const loot = node ? node[3].map(([item, , u]): [number, number] => [item, round(u * node[5], 3)])
      : Object.entries(o.loot).filter(([, e]) => e.length < 3).map(([item, e]): [number, number] => [+item, round(e[1], 3)]).filter(([, u]) => u > 0);
    if (!loot.length) continue;
    const kind = lock?.[1] ? lock[0] : CHEST.test(o.name) ? 'c' : 'g';
    boxes.push([o.name, kind, lock?.[1] ?? 0, round(n, 2), loot, +id]);
  }
  boxes.sort((x, y) => y[3] - x[3]);
  // Forever's new dungeons: only NorgannonDB's sightings (about one of each mob), no 1.12 data to count from.
  const known = list.some((m) => C.creatures[m[0]]);
  const pw = packWalk(stand.map(([, x, y, z]) => [x, y, z]));
  if (stand.length) spawned[name] = { map, place: Object.keys(SPLITS).find((p) => SPLITS[p]!.parts.some((x) => x.name === name)) ?? name, calm: [...new Set(stand.map((x) => x[0]))].filter(calm), mobs: stand, things: things.filter(([id]) => boxes.some((b) => b[5] === id)) };
  return { lv: [lo, hi], mobs: list.map((m): [number, number] => [m[0], countOf(m)]).filter(([, n]) => n > 0), boxes, ...(pw ?? {}), ...(known ? {} : { few: 1 as const }) };
}
const objectsOn = (map: number): Thing[] => Object.entries(C.nodes).flatMap(([id, nodes]) => nodes.filter((n) => n[0] === map).map((n): Thing => [id, n[5], n[1], n[2], n[3]]));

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
  const spawns = list.flatMap((m) => (C.inside[m[0]] ?? []).filter((p) => p[0] === split.map).map((p) => ({ id: m[0], x: p[1], y: p[2], z: p[3], w: p[4], roams: p[5], part: partOf(m[0]) })));
  if (!spawns.some((p) => p.part)) return null;
  // The runs are separate areas of the map: spawns within AREA_YARDS of each other chain into one area, and an area takes
  // the run most kinds of creature filed in it belong to (one with none, the nearest area's). Kinds, not spawns: the
  // many Plague Ghouls filed under Stratholme's Undead side also roam the streets of the Live one.
  const gap = (p: { x: number; y: number; z: number }, x: number, y: number, z: number): number => Math.hypot(p.x - x, p.y - y, (p.z - z) * 2);
  const parent = spawns.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < spawns.length; i++) for (let j = i + 1; j < spawns.length; j++) if (gap(spawns[i]!, spawns[j]!.x, spawns[j]!.y, spawns[j]!.z) <= AREA_YARDS) parent[find(i)] = find(j);
  const tallies = new Map<number, Map<string, Set<number>>>();
  spawns.forEach((p, i) => { if (!p.part) return; const t = tallies.get(find(i)) ?? new Map<string, Set<number>>(); t.set(p.part, (t.get(p.part) ?? new Set<number>()).add(p.id)); tallies.set(find(i), t); });
  const areaRun = new Map([...tallies].map(([root, t]) => [root, [...t].sort((x, y) => y[1].size - x[1].size)[0]![0]]));
  const labelled = spawns.map((p, i) => ({ ...p, run: areaRun.get(find(i)) })).filter((p) => p.run);
  const nearest = (x: number, y: number, z: number): string => labelled.reduce((best, p) => (gap(p, x, y, z) < best[0] ? [gap(p, x, y, z), p.run!] as [number, string] : best), [Infinity, labelled[0]!.run!] as [number, string])[1];
  spawns.forEach((p, i) => { p.part = areaRun.get(find(i)) ?? nearest(p.x, p.y, p.z); });
  const counts = new Map<string, Map<number, number>>(), objects = new Map<string, Thing[]>(), where = new Map<string, DungeonSpawns['runs'][string]['mobs']>();
  for (const p of spawns) {
    const w = p.part ?? nearest(p.x, p.y, p.z), c = counts.get(w) ?? new Map<number, number>();
    c.set(p.id, (c.get(p.id) ?? 0) + p.w); counts.set(w, c);
    (where.get(w) ?? where.set(w, []).get(w)!).push(p.roams === undefined ? [p.id, p.x, p.y, p.z, p.w] : [p.id, p.x, p.y, p.z, p.w, p.roams]);
  }
  for (const [id, nodes] of Object.entries(C.nodes)) for (const n of nodes) if (n[0] === split.map) { const w = nearest(n[1], n[2], n[3]); (objects.get(w) ?? objects.set(w, []).get(w)!).push([id, n[5], n[1], n[2], n[3]]); }
  const out = new Map<string, DungeonsFile[string]>();
  for (const p of split.parts) {
    const c = counts.get(p.name);
    if (!c) continue;
    // Mobs with no spawn inside in 1.12 (summoned bosses, Forever's additions) go where AllTheThings files them.
    const listed = list.filter((m) => c.has(m[0]) || (!C.inside[m[0]]?.some((q) => q[0] === split.map) && partOf(m[0]) === p.name));
    const e = entry(p.name, split.map, listed, (m) => (c.has(m[0]) ? Math.round(c.get(m[0])! * 100) / 100 : Math.max(1, m[7])), objects.get(p.name) ?? [], where.get(p.name) ?? []);
    out.set(p.name, p.group ? { ...e, group: p.group } : e);
  }
  return out;
}

const rowOf = new Map(mobs.map((m) => [m[0], m]));
const fresh: [string, MobRow[]][] = []; // Forever's new ones, after the 1.12 ones they're measured by
for (const [place, list] of byPlace) {
  const wings = SPLITS[place] ? splitRuns(list, SPLITS[place]!) : null;
  if (wings) { for (const [name, e] of wings) out[name] = e; continue; }
  // Its map: the one most of its mobs spawn on in 1.12 (none for Forever's new dungeons).
  const maps = new Map<number, number>();
  for (const m of list) { const mp = C.creatures[m[0]]?.map; if (mp !== undefined) maps.set(mp, (maps.get(mp) ?? 0) + 1); }
  const map = [...maps].sort((x, y) => y[1] - x[1])[0]?.[0];
  const stand = list.flatMap((m) => (C.inside[m[0]] ?? []).filter((p) => p[0] === map).map((p): DungeonSpawns['runs'][string]['mobs'][number] => (p[5] === undefined ? [m[0], p[1], p[2], p[3], p[4]] : [m[0], p[1], p[2], p[3], p[4], p[5]])));
  if (!list.some((m) => C.creatures[m[0]])) { fresh.push([place, list]); continue; }
  out[place] = entry(place, map ?? -1, list, (m) => round(standing(m[0], map), 2) || Math.max(1, m[7]), map !== undefined ? objectsOn(map) : [], stand);
}
const missed = Object.entries(out).map(([name, d]) => settleBosses(name, d)).filter((x) => x > 0), missedTrash = middle(missed);
log(`trash is recorded ${round(missedTrash, 1)} times less fully than bosses (${missed.length} dungeons, ${round(Math.min(...missed), 1)} to ${round(Math.max(...missed), 1)})`);
// The same for Wowhead's counts, over the 1.12 dungeons it was read for (three bosses and most of the trash of each).
const missedW = Object.values(out).map((d) => {
  const read = d.mobs.filter(([id]) => lootedOf(id) >= 100), boss = new Set(d.bosses);
  const usual = middle(read.filter(([id, n]) => boss.has(id) && n >= SURE).map(([id]) => lootedOf(id))), trash = read.filter(([id]) => !boss.has(id) && standing(id) > 0);
  return usual && trash.length >= 5 ? trash.reduce((s, [, n]) => s + n, 0) / trash.reduce((s, [id]) => s + lootedOf(id) / usual, 0) : 0;
}).filter((x) => x > 0), missedWowhead = middle(missedW);
log(`Wowhead records trash ${round(missedWowhead, 1)} times less fully than bosses (${missedW.map((x) => round(x, 1)).join(', ')})`);
// Tarnished Undermine Reals, Forever's daily currency: AllTheThings' Undermine Trader file lists the bosses that give each
// player one, once a day, and the crate it sells for them, whose contents Wowhead has recorded.
const trader = path.join(STATE, 'src', 'att', '.contrib', '.db', 'forever', 'expansion features', 'undermine trader.lua');
const traderText = fs.existsSync(trader) ? fs.readFileSync(trader, 'utf8') : '';
const realBosses = new Set([...traderText.matchAll(/\bhqt\(\d+, name\(HEADERS\.NPC, (\d+)\)\)/g)].map((m) => +m[1]!));
const crates = [...traderText.matchAll(/\btur\((\d+), i\((\d+)/g)].flatMap((m): RealsFile[] => {
  const held = WH[`item:${m[2]}`]?.drops;
  return held ? [{ crate: +m[2]!, cost: +m[1]!, opened: held.of, items: Object.entries(held.items).map(([i, [n, stack = 1]]): [number, number] => [+i, round((n / held.of) * stack, 4)]) }] : [];
});
for (const [place, list] of fresh) out[place] = newDungeon(place, list, missedTrash, missedWowhead) ?? entry(place, -1, list, (m) => Math.max(1, m[7]));
/** Forever's new dungeons have no recorded spawns. A dungeon's bosses, where two written guides (Warcraft Tavern's, and
 *  forg.gg's, Method's or wow.gg's, read in December 2026) agree they are, put on the landmarks of the client's own map: its
 *  ponds, gates, bridges, pens and round rooms. Its trash stays without a place. */
const GUIDED: Record<string, { map: number; bosses: [number, number, number, number][] }> = {
  "The Shaper's Terrace": { map: 3001, bosses: [
    [261974, -5888, -871.8, 111], [253201, -5639.1, -887.5, 20], [262297, -5457.1, -796.4, 20], // Cinder, Titanosaur, Snowtalon
    [261811, -5607.8, -1494.8, 40], [272561, -5538.1, -1341.2, 32], [262127, -5815.5, -1763.6, 18], // Tor'Rel, Vitrix, Direhorn Matriarch
    [261812, -5926.4, -1496.2, 3], [261813, -5886.6, -1190.4, 2], [262081, -5919.3, -1251.6, 9], // Thunderhoof, Venomridge, Bolt
    [261809, -5845.3, -1597.2, 37], [261993, -6097.1, -1900.1, 53], // Nanaya, King Op
  ] },
  'Alcaz Prison': { map: 2994, bosses: [
    [255997, -8797, 2966, 18], [255391, -8886, 2888, 13.2], [257016, -8812, 2966, 5.8], // Ca'zass, Wrex, Katerina
    [255702, -8892, 2966, 5.8], [256236, -8763, 2854, 13.2], // Blazeroar, the Questioner
  ] },
  'The Drowned City': { map: 2970, bosses: [
    [258905, -13325, 2470, 0.6], [263886, -13490, 2605, -58.3], [264172, -13610, 2790, -34], [258924, -13515, 2800, -10.8], // Zul'Alai, Primeval Elemental, Umbra, Var'Taka
    [260042, -13095, 2715, -32.6], [260202, -13325, 3075, -7.8], [260243, -13320, 3350, -0.6], // Dreadrise, Deathless Marrow, Min'loth
  ] },
  "Krol'dok Stronghold": { map: 3039, bosses: [
    [258966, -7545, -3830, 125.7], [258972, -7520, -4060, 150.7], [259281, -7455, -4290, 157], // Grox, Zarmok, Ashka
    [258964, -7315, -4025, 264.2], [264773, -7130, -4480, 242], [258968, -6850, -4580, 241.3], // Nar'gurk, Toof, Mugg
  ] },
  'Blackmaw Hold': { map: 2974, bosses: [
    [247206, 3370, 3565, 359], [247195, 3725, 3375, 284], [247198, 3330, 3370, 253.5], [269104, 3300, 3305, 262], // Impaan, Withermaw, Bonesnout, Moontouched Wanderer
    [247231, 3250, 2912, 204], [247209, 3660, 2895, 172], [247207, 3470, 2950, 136], [247234, 3500, 3010, -62.6], // Unbound Spirit, Bloodmane, Behemoth, Varrox
  ] },
};
// Others from Wowhead's map pins of what was looted there: as many spots of each mob as a run has of it.
for (const [place, { map, name, top, left, high, wide, above, below }] of Object.entries(PINNED)) {
  const mobs = (out[place]?.mobs ?? []).flatMap(([id, n]) => { const pins = (WH[`npc:${id}`]?.pins?.[name] ?? []).map(([x, y]): [number, number] => [top - (y / 100) * high, left - (x / 100) * wide]), spots = spotsOf(pins, Math.max(1, Math.round(n))); return spots.map(([x, y]): [number, number, number, number, number] => [id, round(x, 1), round(y, 1), below?.[1].includes(id) ? below[0] : above, round(n / spots.length, 3)]); });
  if (mobs.length) spawned[place] = { map, place, calm: [], mobs, things: [] };
}
for (const [place, { map, bosses }] of Object.entries(GUIDED)) { const here = new Set(out[place]?.bosses); if (here.size) spawned[place] = { map, place, calm: [], mobs: bosses.filter(([id]) => here.has(id)).map(([id, x, y, z]) => [id, x, y, z, 1]), things: [] }; }
for (const d of Object.values(out)) { const reals = d.mobs.map(([id]) => id).filter((id) => realBosses.has(id)); if (reals.length) d.reals = reals; }
writeJson(path.join(OUT, 'dungeons.json'), out);
writeJson(path.join(OUT, 'dungeon-times.json'), await runTimes(Object.keys(out)));
if (crates[0]) writeJson(path.join(OUT, 'reals.json'), crates[0]);
writeJson(path.join(STATE, 'dungeons', 'spawns.json'), { missed: missedWowhead, runs: spawned } satisfies DungeonSpawns);
log(`Reals: ${Object.values(out).reduce((s, d) => s + (d.reals?.length ?? 0), 0)} daily bosses in ${Object.values(out).filter((d) => d.reals).length} dungeons${crates[0] ? `, ${crates[0].cost} buy a crate (${crates[0].items.length} items, ${crates[0].opened} opened)` : ''}`);
// The mobs' own rows take what this step worked out, so a mob's details, Grinding and Dungeons agree: how many a run has
// of each boss, and of every mob the loot step knows no spawn of. Forever's new raids: AllTheThings' bosses, once a lockout.
const aRun = new Map<number, number>(), bossIds = new Set(Object.values(out).flatMap((d) => d.bosses ?? []));
for (const d of Object.values(out)) for (const [id, n] of d.mobs) aRun.set(id, (aRun.get(id) ?? 0) + n);
for (const [id, n] of aRun) { const m = rowOf.get(id)!; if (bossIds.has(id) || !m[14] || m[10] & ESTIMATED) m[14] = round(n, 2); }
for (const d of Object.values(out)) for (const [id] of d.mobs) { const m = rowOf.get(id)!, boss = bossIds.has(id); if (!m[3]) estimate(m, d.lv[1], typicalHp(d.lv[1], boss), boss); }
for (const place of ['Hyjal Summit', 'Barrow Deeps'])
  for (const id of attOf(place).bosses) { const m = rowOf.get(id); if (m && m[5] === place) estimate(m, 63, 0, true, 3); }
writeJson(path.join(OUT, 'loot', 'mobs.json'), mobs);
log(`${Object.keys(out).length} dungeons, ${Object.values(out).reduce((s, d) => s + d.boxes.length, 0)} kinds of lootable object in them`);
