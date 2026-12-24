// Herb and ore nodes, for gathering routes (public/data/nodes.json): where they grow in Forever, which can grow at
// each spot, what share is up at once, how long one takes to come back, and what gathering one gives.
//   spots: QuestieDB's Forever object data (zone map %). A spot that can grow several nodes (an ore spot that is Gold
//     one time and Mithril the next) is listed once per node there; those become one site with a list of nodes.
//     Zones QuestieDB has no spots for yet (Forever's new zones: Mount Hyjal, Riverglades, Shen'dralas, Zephras Isle)
//     take theirs from GatherMate2_Data (its Forever node positions, taken from Wowhead's map pins), matched to the
//     nodes by name (a name is the 1.12 object of that name that spawns most, not its rare event copies). Its Forever-only nodes have no 1.12 data:
//     Demonsage's and Marefoil's yields are the gathers Wowhead has recorded (source/wowhead.json, with Marefoil's spots,
//     which GatherMate2_Data has none of); Heavy Thorium Vein's skill, yields and swings are estimates from the nearest
//     1.12 nodes until one is recorded.
//   up at once and respawn: CMaNGOS 1.12 (source/classic.json.gz). Its pools keep only some of a zone's spawns of a node
//     up; that share, from the 1.12 spawns inside the zone, applies to Forever's sites. A node 1.12 doesn't have in the
//     zone takes its share across every zone; one 1.12 doesn't have at all counts as always up.
//   skill: the client's Lock table (wago.tools). Yields: the 1.12 node loot for ore; for herbs what Wowhead's players
//     gathered (source/wowhead.json), at the amounts since Forever's December 17 hotfix (EG Link's players' picks).
//   zone map % <-> world yards: the client's UiMapAssignment (state/maps, saved by npm run maps).
import path from 'node:path';
import fs from 'node:fs';
import type { FightsFile, HostileFile, Maps, NodeYield, NodesFile, WowheadFile } from '../shared/types.d.ts';
import { dpsByLevel, loadClassic, type ClassicNode } from './lib/classic.ts';
import { aggroRadius } from './lib/paths.ts';
import { Sources, parseCsv } from './lib/sources.ts';
import { OUT, ROOT, STATE, logger, readJson, round, writeJson } from './lib/util.ts';

const SAME_SITE = 3; // yards: points this close are one spot
const HEIGHT_MATCH = 10; // yards: a Forever spot and a 1.12 spawn this close are the same spawn
const log = logger('nodes');

const C = loadClassic();
const src = new Sources(path.join(STATE, 'src'));
const Q = await src.questie();
const W = await src.wago();
const maps = readJson<Maps>(path.join(OUT, 'maps.json'), {});
const assignFile = path.join(STATE, 'maps', 'UiMapAssignment.csv');
if (!fs.existsSync(assignFile)) throw new Error(`${assignFile} is missing: run npm run maps first`);
const assigns = parseCsv(fs.readFileSync(assignFile, 'utf8'));

// Which objects are herb or ore nodes, and the skill each needs.
const lockSkill = new Map<number, ['h' | 'o', number]>();
for (const r of W.Lock)
  for (let j = 0; j < 8; j++) {
    const idx = r[`_Index_${j}`];
    if (r[`Type_${j}`] === '2' && (idx === '2' || idx === '3')) {
      lockSkill.set(+(r.ID ?? 0), [idx === '2' ? 'h' : 'o', +(r[`Skill_${j}`] ?? 0)]);
      break;
    }
  }

const out: NodesFile = { types: {}, zones: {} };
const median = (a: number[]): number => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 300;
for (const [id, o] of Object.entries(C.objects)) {
  const lock = lockSkill.get(o.lock);
  // Skill 0: a quest object or debris on a gathering lock (Serpentbloom, Plant Bundle, Beached Sea Creature), not a node.
  if (!lock || !lock[1]) continue;
  const yields = Object.entries(o.loot)
    .filter(([, [p]]) => p > 0)
    .map(([item, [p, n]]): NodeYield => [+item, round(p * 100, 2), round(n, 3)])
    .sort((a, b) => b[1] - a[1]);
  // Swings a node takes before it's gone (1.12: ore veins several, herbs one), on average.
  const uses = o.uses ? round((o.uses[0] + o.uses[1]) / 2, 2) : 1;
  out.types[id] = [Q.obj.get(+id)?.name || o.name, lock[0], lock[1], yields, median((C.nodes[id] ?? []).map((n) => n[4])), uses];
}

// The share of a set of 1.12 spawns that its pools keep up: a pool shows at most its limit of its members, and a pool
// inside another counts that one's limit over its pools too.
const members = new Map<number, number>();
for (const list of Object.values(C.nodes)) for (const s of list) if (s[5]) members.set(s[5], (members.get(s[5]) ?? 0) + 1);
const children = new Map<number, number>();
for (const [p, [, mom]] of Object.entries(C.pools)) if (mom) children.set(mom, (children.get(mom) ?? 0) + 1);
const upShare = (spawns: ClassicNode[]): number | null => {
  // No pool with a limit says nothing about how many are up (1.12 leaves Black Lotus, Plaguebloom and some local
  // variants unpooled or in unlimited pools, which would count every spot as always up): unknown, so a share from
  // elsewhere applies.
  const limited = (p: number): boolean => { const [max = 0, mom = 0] = C.pools[p] ?? []; return max > 0 || (!!mom && (C.pools[mom]?.[0] ?? 0) > 0); };
  if (!spawns.some((s) => s[5] && limited(s[5]))) return null;
  let up = 0;
  for (const s of spawns) {
    let share = 1;
    if (s[5]) {
      const [max = 0, mom = 0] = C.pools[s[5]] ?? [];
      share = max ? Math.min(1, max / (members.get(s[5]) ?? 1)) : 1;
      const [momMax = 0] = (mom && C.pools[mom]) || [];
      if (momMax) share *= Math.min(1, momMax / (children.get(mom) ?? 1));
    }
    up += share;
  }
  return up / spawns.length;
};
// A node without a known share (not in 1.12, or never pooled there) takes the share of the node with its name, else the
// typical share of pooled nodes.
const known = new Map(Object.keys(out.types).map((id) => [id, upShare(C.nodes[id] ?? [])]));
const byName = new Map<string, number>();
for (const [id, s] of known) if (s !== null && !byName.has(out.types[id]![0])) byName.set(out.types[id]![0], s);
const typical = median([...known.values()].filter((s): s is number => s !== null));
const overall = new Map([...known].map(([id, s]) => [id, s ?? byName.get(out.types[id]![0]) ?? typical]));

// A zone's map, in world yards: [minX, minY, maxX, maxY] (x runs north, y west).
const boxOf = new Map<string, { map: number; box: [number, number, number, number] }>();
for (const a of assigns)
  if (a.UiMin_0 === '0' && a.UiMin_1 === '0' && a.UiMax_0 === '1' && a.UiMax_1 === '1' && !boxOf.has(a.UiMapID!))
    boxOf.set(a.UiMapID!, { map: +a.MapID!, box: [+a.Region_0!, +a.Region_1!, +a.Region_3!, +a.Region_4!] });

let points = 0, noMap = 0;
for (const id of Object.keys(out.types)) {
  for (const [zone, list] of Object.entries(Q.obj.get(+id)?.spawns ?? {})) {
    const ui = maps[zone]?.[0];
    const where = ui ? boxOf.get(String(ui)) : undefined;
    if (!where) { noMap += list.length; continue; }
    const z = (out.zones[zone] ??= { map: where.map, box: where.box, sites: [], up: {} });
    const [minX, minY, maxX, maxY] = where.box;
    const yx = (maxY - minY) / 100, yy = (maxX - minX) / 100; // yards per % across and down
    const spawns = (C.nodes[id] ?? []).filter((s) => s[0] === where.map);
    for (const [px = 0, py = 0] of list) {
      points++;
      // Its height: the 1.12 spawn of this node at the spot, if any (a vein in a cave sits far under the ground above).
      const wx = maxX - py * yy, wy = maxY - px * yx;
      let h: number | undefined, best = HEIGHT_MATCH;
      for (const s of spawns) { const d = Math.hypot(s[1] - wx, s[2] - wy); if (d <= best) { best = d; h = round(s[3], 1); } }
      // One site per spot and level: a cave vein right under a vein on the ground above is a site of its own.
      const site = z.sites.find((s) => Math.hypot((s[0] - px) * yx, (s[1] - py) * yy) <= SAME_SITE && (h === undefined || s[3] === undefined || Math.abs(s[3] - h) < 6));
      if (site) { if (!site[2].includes(+id)) site[2].push(+id); if (site[3] === undefined && h !== undefined) site[3] = h; }
      else z.sites.push(h === undefined ? [round(px, 2), round(py, 2), [+id]] : [round(px, 2), round(py, 2), [+id], h]);
    }
    // 1.12's share up for this node, from its spawns inside the zone's map.
    const inZone = (C.nodes[id] ?? []).filter((s) => s[0] === where.map && s[1] >= minX && s[1] <= maxX && s[2] >= minY && s[2] <= maxY);
    z.up[id] = round(upShare(inZone) ?? overall.get(id) ?? typical, 3);
  }
}
// Forever's new zones, from GatherMate2_Data, where QuestieDB has no spots.
const GM = await src.gathermate();
/** A Lua section of GatherMate2's Constants: { ... } after `["Herb Gathering"] = `, braces matched. */
const section = (text: string, name: string): string => {
  const at = text.indexOf(`["${name}"] = {`);
  if (at < 0) return '';
  let depth = 0, i = text.indexOf('{', at);
  const from = i;
  for (; i < text.length; i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) break; }
  return text.slice(from + 1, i);
};
/** GatherMate2 node id -> the node names it stands for (its name and any variants). */
const gmNames = (sec: string): Map<number, string[]> => {
  const out = new Map<number, string[]>();
  for (const m of sec.matchAll(/\["([^"]+)"\]\s*=\s*(?:(\d+)|\{\s*id\s*=\s*(\d+),\s*variants\s*=\s*\{([^}]*)\})/g)) {
    const id = Number(m[2] ?? m[3]);
    const names = [m[1]!, ...[...(m[4] ?? '').matchAll(/"([^"]+)"/g)].map((v) => v[1]!)];
    out.set(id, [...(out.get(id) ?? []), ...names]);
  }
  return out;
};
/** A GatherMate2 data file: zone uiMapID -> [x %, y %, node id][]. Coordinates pack as XXXXYYYY00 (hundredths of a %). */
const gmData = (text: string): Map<number, [number, number, number][]> => {
  const out = new Map<number, [number, number, number][]>();
  for (const z of text.matchAll(/\[(\d+)\]\s*=\s*\{([^}]*)\}/g)) {
    const list: [number, number, number][] = [];
    for (const e of z[2]!.matchAll(/\[(\d+)\]\s*=\s*(\d+)/g)) {
      const k = Number(e[1]);
      list.push([Math.floor(k / 1e6) / 100, (Math.floor(k / 100) % 10000) / 100, Number(e[2])]);
    }
    out.set(Number(z[1]), list);
  }
  return out;
};
// Forever-only nodes: estimates from the nearest 1.12 nodes (made-up object ids below zero, by GatherMate2's id).
const ofName = (n: string) => Object.entries(out.types).find(([, t]) => t[0] === n);
const WH = readJson<WowheadFile>(path.join(ROOT, 'source', 'wowhead.json'), {});
/** What a node gives, from the gathers Wowhead has recorded: [item, % of gathers, units a gather, [least, most]]. The lotuses
 *  are left out: Black Lotus is added below as the hotfix has it, and Death Lotus comes with the Lotus Claw glove enchant, so
 *  the page adds it when that's chosen. */
const LOTUSES = new Set([13468, 248822]);
type Recorded = [item: number, pct: number, units: number, range: [number, number]];
const gathered = (object: number | string): Recorded[] => {
  const t = WH[`object:${object}`]?.drops;
  return t ? Object.entries(t.items).filter(([item, [n]]) => !LOTUSES.has(+item) && n / t.of >= 0.02)
    .map(([item, [n, each = 1, most = each]]): Recorded => [+item, round((n / t.of) * 100, 1), round((n / t.of) * each, 3), [2 * each - most, most]]).sort((a, b) => b[1] - a[1]) : [];
};
const rich = ofName('Rich Thorium Vein')?.[1];
/** The game's own objects for the made-up ids below. */
const OBJECTS: Record<string, number> = { '-4401': 566786, '-4402': 566788 };
const ESTIMATED: Record<string, NodesFile['types'][string]> = {
  // Each gives a 1.12 herb and its own: Mountain Silversage and Demonsage, Dreamfoil and Marefoil.
  '-4401': ['Demonsage', 'h', 300, [], 300, 1],
  '-4402': ['Marefoil', 'h', 300, [], 300, 1],
  ...(rich ? { '-4201': ['Heavy Thorium Vein', 'o', 300, rich[3].map(([item, p, n]): NodeYield => [item === 10620 ? 248815 : item, p, n]), rich[4], rich[5]] as NodesFile['types'][string] } : {}),
};
// How many herbs a pick gives is a roll: 1 to 3, each as likely, before Blizzard's December 17, 2026 hotfix ("the average
// number of herbs harvested per node has been increased by 100%", https://worldofwarcraft.blizzard.com/en-gb/news/24315281).
// EG Link's players' picks show what it did: 2.0 herbs a pick on the builds before it (463 picks), 4.0 since (140), and
// single picks of 2, 3, 4, 5 and 6 with the middle ones most often, as the old roll made twice and added up gives (an even 2
// to 6 fits those picks 50 times worse, and 1 to 7 or 4 to 6 not at all). So a pick is that many old rolls, as many as the
// newest builds' average says: 2 now. Demonsage and Marefoil nodes too (4 to 6 of each herb in every pick recorded since),
// but not the scarce extras in a node (Stranglevine: still one, as often). The high-level herbs also "have a 1-3% chance to
// also contain 1 bonus Black Lotus".
const HOTFIX_BUILD = '1.60.1.71542', PICKS = 100; // the first build with only the new amounts; picks enough to tell by
const BLACK_LOTUS = 13468;
const LOTUS_BONUS = new Set(['Gromsblood', 'Golden Sansam', 'Dreamfoil', 'Mountain Silversage', 'Plaguebloom', 'Icecap', 'Black Lotus', 'Demonsage', 'Marefoil']);
const isPicked = ([item, pct]: readonly [number, number, ...unknown[]]): boolean => pct >= 50 && item !== BLACK_LOTUS; // the herb a node is for
let picks = 0, herbs = 0, before = 0;
for (const [, seen] of await src.gathers(HOTFIX_BUILD)) {
  if (picks >= PICKS) break;
  for (const [id, [n, got]] of seen) {
    const herb = out.types[id]?.[1] === 'h' ? out.types[id]![3].find(isPicked) : undefined;
    if (herb) { picks += n; herbs += got.get(herb[0]) ?? 0; before += n * herb[2]; }
  }
}
const ROLLS = picks >= PICKS ? Math.max(1, Math.round(herbs / before)) : 2;
log(`herbs a pick: ${picks ? round(herbs / picks, 2) : '?'} over the newest ${picks} recorded, so ${ROLLS} rolls`);
/** An amount from least to most, each as likely, rolled and added up: [the least there can be, then the % of each amount from it up]. */
function rolled([least, most]: [number, number], rolls: number): number[] {
  let chance = [1];
  for (let r = 0; r < rolls; r++) {
    const next = Array<number>(chance.length + most - least).fill(0);
    chance.forEach((c, i) => { for (let k = 0; k <= most - least; k++) next[i + k]! += c / (most - least + 1); });
    chance = next;
  }
  return [least * rolls, ...chance.map((c) => round(c * 100, 1))];
}
/** A herb node's yields: Wowhead's recorded gathers of it, or of the node with its name (1.12's own extras of a local variant
 *  stay), at today's amounts. */
const recordOf = new Map<string, string>();
for (const [id, t] of Object.entries(out.types)) if (t[1] === 'h' && WH[`object:${id}`]?.drops && !recordOf.has(t[0])) recordOf.set(t[0], id);
function herbYields([name, , , was]: NodesFile['types'][string], id: string): NodeYield[] {
  const object = OBJECTS[id] ?? id, own = !!WH[`object:${object}`]?.drops, rec = gathered(own ? object : recordOf.get(name) ?? object);
  const old = was.filter(([item, pct]) => !rec.some(([i]) => i === item) && (pct >= 50 || !own)).map(([item, pct, n]): Recorded => [item, pct, n, pct >= 50 && item !== BLACK_LOTUS ? [1, 3] : [1, 1]]);
  const y = [...rec, ...old].sort((a, b) => b[1] - a[1])
    .map(([item, pct, n, range]): NodeYield => (isPicked([item, pct]) ? [item, pct, round(n * ROLLS, 3), rolled(range, ROLLS)] : [item, pct, n]));
  if (LOTUS_BONUS.has(name)) { const lotus = y.find(([item]) => item === BLACK_LOTUS); if (lotus) lotus[2] = round(lotus[2] + 0.02, 3); else y.push([BLACK_LOTUS, 2, 0.02]); }
  return y;
}
for (const types of [out.types, ESTIMATED]) for (const [id, t] of Object.entries(types)) if (t[1] === 'h') t[3] = herbYields(t, id);
const uiZone = new Map(Object.entries(maps).map(([zone, [ui]]) => [ui, zone]));
const questieZones = new Set(Object.keys(out.zones));
let gmPoints = 0, gmUnknown = 0;
for (const [kind, data, sec] of [['h', GM.herbs, 'Herb Gathering'], ['o', GM.ores, 'Mining']] as const) {
  const names = gmNames(section(GM.names, sec));
  const typesFor = new Map<number, string[]>();
  for (const [gid, ns] of names) {
    // A name is one node: the 1.12 object with that name that spawns most (Mountain Silversage, not its rare Felwood and
    // Zul'Gurub event copies, which would split each spot's chance three ways).
    const named = Object.entries(out.types).filter(([, t]) => t[1] === kind && ns.includes(t[0]));
    const main = named.sort(([a], [b]) => (C.objects[b]?.spawns ?? 0) - (C.objects[a]?.spawns ?? 0))[0];
    const ids = main ? [main[0]] : [];
    if (!ids.length && ESTIMATED[`-${gid}`]?.[1] === kind) { out.types[`-${gid}`] = ESTIMATED[`-${gid}`]!; ids.push(`-${gid}`); }
    if (ids.length) typesFor.set(gid, ids);
  }
  for (const [ui, list] of gmData(data)) {
    const zone = uiZone.get(ui), where = boxOf.get(String(ui));
    if (!zone || !where || questieZones.has(zone)) continue;
    const z = (out.zones[zone] ??= { map: where.map, box: where.box, sites: [], up: {} });
    const [minX, minY, maxX, maxY] = where.box, yx = (maxY - minY) / 100, yy = (maxX - minX) / 100;
    // Marefoil, which GatherMate2_Data has no spots of: Wowhead's map pins.
    const marefoil = kind === 'h' ? WH['object:566788']?.pins?.[maps[zone]?.[1] ?? ''] ?? [] : [];
    if (marefoil.length && !list.some(([, , gid]) => gid === 4402)) list.push(...marefoil.map(([x, y]): [number, number, number] => [x, y, 4402]));
    for (const [px, py, gid] of list) {
      const ids = typesFor.get(gid);
      if (!ids) { gmUnknown++; continue; }
      gmPoints++;
      const site = z.sites.find((s) => Math.hypot((s[0] - px) * yx, (s[1] - py) * yy) <= SAME_SITE);
      for (const id of ids) {
        if (site) { if (!site[2].includes(+id)) site[2].push(+id); }
        z.up[id] ??= round(overall.get(id) ?? typical, 3); // no 1.12 spawns here: the node's share elsewhere
      }
      if (!site) z.sites.push([round(px, 2), round(py, 2), ids.map(Number)]);
    }
  }
}
// Nodes that grow in each other's places. GatherMate2 lists a spot once per node seen there, its position rounded to a
// tenth of a percent of the map (3.5 yards) and taken where the gatherer stood. Two nodes that don't share spawn points
// are seen within PIN_YARDS of each other about 1% of the time (311 pairs in 1.12's zones); in Mount Hyjal Demonsage is on
// Mountain Silversage's spots 35% of the time and Heavy Thorium on Rich Thorium's 98%. Those are one set of spots that
// grow one or the other, and a spot only one has been seen on so far grows both all the same. How often each: with a
// spots seen as the first, b as the second and both as either, a share both / b of all spots has been seen as the first,
// and that takes -ln(1 - both / b) sightings a spot (Poisson); the two rates side by side are the mix.
const PIN_YARDS = 10, SHARED = 0.2, MIN_SPOTS = 25;
for (const [zone, z] of Object.entries(out.zones)) {
  if (questieZones.has(zone)) continue;
  const yx = (z.box[3] - z.box[1]) / 100, yy = (z.box[2] - z.box[0]) / 100;
  const near = (a: [number, number, ...unknown[]], b: [number, number, ...unknown[]]): boolean => Math.hypot((a[0] - b[0]) * yx, (a[1] - b[1]) * yy) <= PIN_YARDS;
  const ids = Object.keys(z.up).map(Number), used = new Set<number>();
  for (const a of ids) for (const b of ids) {
    if (a === b || used.has(a) || used.has(b) || out.types[a]![1] !== out.types[b]![1]) continue;
    const A = z.sites.filter((s) => s[2].includes(a)), B = z.sites.filter((s) => s[2].includes(b));
    if (A.length > B.length || A.length < MIN_SPOTS) continue;
    const both = A.filter((s) => B.some((t) => near(s, t))).length;
    if (both / A.length < SHARED) continue;
    used.add(a).add(b);
    const rate = (seen: number, of: number): number => -Math.log(1 - Math.min(seen / of, 1 - 0.5 / of)); // seen on every one: half a spot short
    const ra = rate(both, B.length), rb = rate(both, A.length), mix = ra / (ra + rb);
    // One site per spot, the first position kept.
    const merged: typeof z.sites = [];
    for (const s of z.sites) {
      if (!s[2].includes(a) && !s[2].includes(b)) { merged.push(s); continue; }
      const at = merged.find((t) => t[2].includes(a) && near(s, t));
      if (at) { for (const id of s[2]) if (!at[2].includes(id)) at[2].push(id); }
      else { for (const id of [a, b]) if (!s[2].includes(id)) s[2].push(id); merged.push(s); }
    }
    z.sites = merged;
    // A spot's chance of each is its share up over the nodes it can be: the pair's share up, by the mix instead of half and half.
    const share = z.up[b]!;
    z.up[a] = round(2 * share * mix, 3);
    z.up[b] = round(2 * share * (1 - mix), 3);
    log(`${maps[zone]?.[1]}: ${out.types[a]![0]} and ${out.types[b]![0]} grow on the same spots (${both} of ${A.length} seen on both): ${Math.round(mix * 100)}% ${out.types[a]![0]}`);
  }
}
for (const [zone, z] of Object.entries(out.zones)) if (!z.sites.length) delete out.zones[zone]; // only nodes we don't know
log(`GatherMate2_Data: ${gmPoints} points in zones QuestieDB has none for${gmUnknown ? `, ${gmUnknown} of nodes we don't know` : ''}`);

// A node on an hour-long timer (Black Lotus) counts as one up per zone at a time.
for (const z of Object.values(out.zones))
  for (const id of Object.keys(z.up))
    if ((out.types[id]?.[4] ?? 0) >= 3600) {
      const spots = z.sites.filter((s) => s[2].includes(+id)).length;
      if (spots) z.up[id] = round(Math.min(z.up[id]!, 1 / spots), 3);
    }

// Which pool each spot is in: a picked node comes back somewhere in its own. 1.12's, by the nearest spawn of the node (the
// pool with a limit, or the one over it); where 1.12 has none, a zone's spots are halved until they're about the size of
// a typical pool, as pools are local: a spawn's nearest neighbor is in its own pool 88% of the time, 31% by chance.
const poolOf = (s: ClassicNode): number => { const [max = 0, mom = 0] = C.pools[s[5]] ?? []; return mom && C.pools[mom]?.[0] ? mom : max ? s[5] : 0; };
const poolSize = new Map<number, number>();
for (const s of Object.values(C.nodes).flat()) if (poolOf(s)) poolSize.set(poolOf(s), (poolSize.get(poolOf(s)) ?? 0) + 1);
const typicalPool = median([...poolSize.values()].flatMap((n) => Array<number>(n).fill(n)));
for (const z of Object.values(out.zones)) {
  const [minX, minY, maxX, maxY] = z.box, at = (s: [number, number, ...unknown[]]): [number, number] => [maxX - (s[1] / 100) * (maxX - minX), maxY - (s[0] / 100) * (maxY - minY)];
  for (const id of Object.keys(z.up)) {
    const spots = z.sites.filter((s) => s[2].includes(+id)).map(at), pool = Array<number>(spots.length).fill(0);
    const spawns = (C.nodes[id] ?? []).filter((s) => s[0] === z.map && poolOf(s) && s[1] >= minX && s[1] <= maxX && s[2] >= minY && s[2] <= maxY);
    if ((out.types[id]?.[4] ?? 0) >= 3600) continue; // one up per zone
    if (spawns.length) spots.forEach(([x, y], i) => { pool[i] = poolOf(spawns.reduce((a, b) => (Math.hypot(b[1] - x, b[2] - y) < Math.hypot(a[1] - x, a[2] - y) ? b : a))); });
    else {
      let next = 0;
      const halve = (list: number[]): void => {
        if (list.length < typicalPool * 1.5) { next++; for (const i of list) pool[i] = next; return; }
        const wide = (k: 0 | 1): number => Math.max(...list.map((i) => spots[i]![k])) - Math.min(...list.map((i) => spots[i]![k])), k = wide(0) > wide(1) ? 0 : 1;
        const by = [...list].sort((a, b) => spots[a]![k] - spots[b]![k]);
        halve(by.slice(0, by.length >> 1)); halve(by.slice(by.length >> 1));
      };
      halve(spots.map((_, i) => i));
    }
    const names = [...new Set(pool)];
    if (names.length > 1) (z.pools ??= {})[id] = pool.map((p) => names.indexOf(p));
  }
}
log(`pools: ${poolSize.size} with a limit, ${typicalPool} spots in a typical one`);

// Mobs that attack a level-60 gatherer, for paths that keep clear of them (paths.ts). Spawns: QuestieDB's, and
// NorgannonDB's for the NPCs QuestieDB has none for (Forever's new zones). A mob attacks when its faction template
// (the client's FactionTemplate) is an enemy of every player (or of both Alliance and Horde), or isn't known (most of the new
// zones' mobs: those not friendly to either side are taken to attack, except in a capital city, where
// they're Forever's new vendors and quest givers); mobs friendly to either
// side, neutral wildlife and anything gray to a level 60 (47 and under) leave a gatherer alone. Health: QuestieDB's, or
// the typical health of a mob of that level and rank where it has none.
const N = await src.norgannon();
const enemy = new Map(W.FactionTemplate.map((r) => [Number(r.ID), Number(r.EnemyGroup)]));
// Capital cities (AreaTable flag 0x100): an NPC there with no faction template is one of Forever's new vendors or quest givers.
const capital = new Set(W.AreaTable.filter((r) => (Number(r.Flags_0) & 0x100) !== 0).map((r) => String(r.ID)));
const attacks = (t: number, zone: string): boolean => { const e = enemy.get(t); if (e === undefined) return !capital.has(zone); return (e & 1) !== 0 || ((e & 2) !== 0 && (e & 4) !== 0); };
const isElite = (rank: number): number => (rank === 1 || rank === 2 || rank === 3 ? 1 : 0);
const hpByLevel = new Map<string, number[]>();
for (const q of Q.npc.values()) if (q.hp > 0 && q.maxLevel > 0) { const k = `${q.maxLevel}/${isElite(q.rank)}`; hpByLevel.set(k, [...(hpByLevel.get(k) ?? []), q.hp]); }
const typicalHp = (level: number, elite: number): number => {
  for (let l = level; l > 0; l--) { const a = hpByLevel.get(`${l}/${elite}`); if (a && a.length >= 5) return median(a); }
  return elite ? 3 * typicalHp(level, 0) : 50 * level;
};
const hostile: HostileFile = {};
let hostiles = 0;
const dpsOf = dpsByLevel(C);
// The same mobs in every zone with a map, with their NPC, for Grinding's fights (below): [x yd, y yd, radius, hp, elite, npc]
const attackers = new Map<string, [number, number, number, number, number, number][]>();
const hpOf = new Map<number, number>(), eliteOf = new Map<number, number>(), levelOf = new Map<number, number>();
const yardsOf = (zone: string): [number, number] | null => {
  const where = boxOf.get(String(maps[zone]?.[0] ?? ''));
  if (!where) return null;
  const [minX, minY, maxX, maxY] = where.box;
  return [(maxY - minY) / 100, (maxX - minX) / 100]; // yards per % across and down
};
for (const id of new Set([...Q.npc.keys(), ...N.keys()])) {
  const q = Q.npc.get(id), x = N.get(id);
  const spawns = Object.keys(q?.spawns ?? {}).length ? q!.spawns : x?.spawns ?? {};
  const friendly = q?.friendlyTo ?? x?.friendlyTo ?? null;
  if (friendly) continue;
  const template = q?.faction || x?.faction || 0;
  const lo = q?.minLevel || x?.minLevel || 0, hi = q?.maxLevel || x?.maxLevel || lo;
  const level = Math.round((lo + hi) / 2);
  if (level < 48 || hi > 63) continue; // (63+: raid bosses NorgannonDB saw outside their raid)
  const elite = isElite(q?.rank || x?.rank || 0);
  const hp = q?.hp || typicalHp(hi, elite);
  hpOf.set(id, hp);
  eliteOf.set(id, elite);
  levelOf.set(id, level);
  for (const [zone, pts] of Object.entries(spawns)) {
    const yd = attacks(template, zone) ? yardsOf(zone) : null;
    if (yd) for (const [px, py] of pts) if (px !== undefined && py !== undefined && px >= 0) (attackers.get(zone) ?? attackers.set(zone, []).get(zone)!).push([px * yd[0], py * yd[1], aggroRadius(level), hp, elite, id]);
    if (!out.zones[zone] || !attacks(template, zone)) continue;
    for (const [px, py] of pts) if (px !== undefined && py !== undefined && px >= 0) { (hostile[zone] ??= []).push([round(px, 2), round(py, 2), level, hp, elite, C.creatures[id]?.dps ?? dpsOf(level, elite === 1)]); hostiles++; }
  }
}
for (const list of Object.values(hostile)) list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
writeJson(path.join(STATE, 'terrain', 'hostile.json'), hostile);
log(`${hostiles} hostile mob spawns (level 48+) in ${Object.keys(hostile).length} gathering zones`);

// Grinding's pulls (public/data/fights.json): farming a mob, you fight it at its spawn points, and the other mobs that
// attack a level 60 within their aggro radius of a spawn point come too. Per mob: its spawn points, and for those where
// others come, which and how many (points with the same company grouped). The page works out at its DPS whether a pull
// would overwhelm the character (more damage than its health before they're all dead: that spawn point is skipped),
// and otherwise what fighting and looting the extra mobs costs and gives. Each mob that comes: [health, melee damage a
// second, elite].
const CELL = 25; // yards: wider than any aggro radius
const grid = new Map<string, Map<string, number[]>>();
for (const [zone, list] of attackers) {
  const g = new Map<string, number[]>();
  list.forEach((a, i) => { const k = `${Math.floor(a[0] / CELL)},${Math.floor(a[1] / CELL)}`; (g.get(k) ?? g.set(k, []).get(k)!).push(i); });
  grid.set(zone, g);
}
const fights: FightsFile = { mobs: {}, pulls: {} };
for (const id of new Set([...Q.npc.keys(), ...N.keys()])) {
  const q = Q.npc.get(id), x = N.get(id);
  const spawns = Object.keys(q?.spawns ?? {}).length ? q!.spawns : x?.spawns ?? {};
  let points = 0;
  const groups = new Map<string, number>();
  for (const [zone, pts] of Object.entries(spawns)) {
    const yd = yardsOf(zone), list = attackers.get(zone), g = grid.get(zone);
    if (!yd) continue;
    for (const [px, py] of pts) {
      if (px === undefined || py === undefined || px < 0) continue;
      points++;
      if (!list || !g) continue;
      const sx = px * yd[0], sy = py * yd[1], cx = Math.floor(sx / CELL), cy = Math.floor(sy / CELL);
      const come = new Map<number, number>();
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++)
        for (const k of g.get(`${i},${j}`) ?? []) {
          const a = list[k]!;
          if (a[5] === id || Math.hypot(a[0] - sx, a[1] - sy) > a[2]) continue;
          come.set(a[5], (come.get(a[5]) ?? 0) + 1);
        }
      if (!come.size) continue;
      const key = JSON.stringify([...come].sort((p, r) => p[0] - r[0]));
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
  }
  if (!points || !groups.size) continue;
  fights.pulls[id] = [points, [...groups].map(([key, n]): [number, [number, number][]] => [n, JSON.parse(key) as [number, number][]]).sort((p, r) => r[0] - p[0])];
  for (const [, list] of fights.pulls[id]![1]) for (const [npc] of list) {
    if (fights.mobs[npc]) continue;
    const e = eliteOf.get(npc) ?? 0, lvl = levelOf.get(npc) ?? 60;
    fights.mobs[npc] = [hpOf.get(npc) ?? 0, C.creatures[npc]?.dps ?? dpsOf(lvl, e === 1), e];
  }
}
writeJson(path.join(OUT, 'fights.json'), fights);
log(`${Object.keys(fights.pulls).length} mobs with other mobs coming into their pulls`);

const sites = Object.values(out.zones).reduce((n, z) => n + z.sites.length, 0);
const multi = Object.values(out.zones).reduce((n, z) => n + z.sites.filter((s) => s[2].length > 1).length, 0);
const changed = writeJson(path.join(OUT, 'nodes.json'), out);
log(`${Object.keys(out.types).length} node types; ${points} Forever points are ${sites} sites (${multi} can grow more than one node) ` +
  `in ${Object.keys(out.zones).length} zones; ${noMap} points in zones without a map${changed ? '' : ' (unchanged)'}`);
