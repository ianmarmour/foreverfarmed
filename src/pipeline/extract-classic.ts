// One-off: turn the CMaNGOS classic-db SQL dump into source/classic.json.gz (committed; 1.12 data never changes).
// Reads the dump's INSERT statements directly, no database needed.
//
//   git clone --depth 1 https://github.com/cmangos/classic-db
//   npm run classic -- classic-db/Full_DB/ClassicDB_1_12_1_z2815.sql.gz
import fs from 'node:fs';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { CLASSIC_FILE, type Classic, type ClassicCreature, type ClassicObject, type LootTable, type Roams } from './lib/classic.ts';
import { round, writeJson } from './lib/util.ts';

type Value = string | number | null;
type Row = Record<string, Value>;

const WANT = new Set([
  'item_template', 'creature', 'creature_movement', 'creature_movement_template', 'creature_linking', 'waypoint_path', 'spawn_group_formation', 'creature_template', 'creature_spawn_entry', 'pool_creature', 'pool_creature_template', 'pool_template', 'spawn_group', 'spawn_group_entry', 'spawn_group_spawn', 'game_event_creature', 'gameobject', 'gameobject_template',
  'spell_template', 'npc_vendor', 'npc_vendor_template', 'creature_loot_template', 'skinning_loot_template',
  'gameobject_loot_template', 'fishing_loot_template', 'reference_loot_template', 'pool_gameobject', 'pool_pool',
]);

/** Every row of the wanted tables, as objects keyed by column name (from each CREATE TABLE). */
async function readDump(file: string): Promise<Map<string, Row[]>> {
  const tables = new Map<string, Row[]>();
  const columns = new Map<string, string[]>();
  let creating: string | null = null;
  const input = fs.createReadStream(file).pipe(zlib.createGunzip());
  for await (const line of readline.createInterface({ input, crlfDelay: Infinity })) {
    if (creating) {
      const col = /^ {2}`(\w+)`/.exec(line);
      if (col?.[1]) columns.get(creating)?.push(col[1]);
      else if (line.startsWith(')')) creating = null;
      continue;
    }
    const create = /^CREATE TABLE `(\w+)`/.exec(line);
    if (create?.[1]) {
      creating = create[1];
      columns.set(creating, []);
      continue;
    }
    const insert = /^INSERT INTO `(\w+)` VALUES /.exec(line);
    if (!insert?.[1] || !WANT.has(insert[1])) continue;
    const cols = columns.get(insert[1]);
    if (!cols) throw new Error(`no CREATE TABLE before INSERT INTO ${insert[1]}`);
    let rows = tables.get(insert[1]);
    if (!rows) tables.set(insert[1], (rows = []));
    for (const tuple of parseTuples(line, insert[0].length)) {
      const row: Row = {};
      cols.forEach((c, i) => (row[c] = tuple[i] ?? null));
      rows.push(row);
    }
  }
  return tables;
}

/** `(1,'a\'b',NULL),(2,...);` into arrays of values. */
function parseTuples(s: string, i: number): Value[][] {
  const out: Value[][] = [];
  let tuple: Value[] = [];
  while (i < s.length) {
    const c = s[i];
    if (c === '(') { tuple = []; i++; continue; }
    if (c === ')') { out.push(tuple); i++; continue; }
    if (c === ',' || c === ';' || c === ' ') { i++; continue; }
    if (c === "'") {
      let v = '';
      i++;
      while (i < s.length && s[i] !== "'") {
        if (s[i] === '\\') {
          const e = s[i + 1];
          v += e === 'n' ? '\n' : e === 'r' ? '\r' : e === 't' ? '\t' : e === '0' ? '\0' : (e ?? '');
          i += 2;
        } else if (s[i] === "'" && s[i + 1] === "'") {
          v += "'";
          i += 2;
        } else v += s[i++];
      }
      i++;
      tuple.push(v);
      continue;
    }
    let j = i;
    while (j < s.length && s[j] !== ',' && s[j] !== ')') j++;
    const raw = s.slice(i, j);
    tuple.push(raw === 'NULL' ? null : Number(raw));
    i = j;
  }
  return out;
}

const num = (v: Value | undefined): number => (typeof v === 'number' ? v : Number(v ?? 0));

/** [item, chance (negative = quest), group, mincount (negative = reference id), maxcount] */
type LootRow = [number, number, number, number, number];

function lootRows(rows: Row[] = []): Map<number, LootRow[]> {
  const m = new Map<number, LootRow[]>();
  for (const r of rows) {
    const e = num(r.entry);
    const row: LootRow = [num(r.item), num(r.ChanceOrQuestChance), num(r.groupid), num(r.mincountOrRef), num(r.maxcount)];
    const list = m.get(e);
    if (list) list.push(row);
    else m.set(e, [row]);
  }
  return m;
}

/**
 * Expected loot per corpse/node of a loot template, following CMaNGOS rules: ungrouped entries roll on their own;
 * a group gives one item (explicit chances first, the rest split what is left evenly); a negative mincount
 * points to a reference template, rolled maxcount times.
 */
function evaluate(rows: LootRow[], refs: Map<number, LootRow[]>, mult = 1, out = new Map<number, [number, number]>(), quest = new Set<number>(), depth = 0) {
  if (depth > 6) return { out, quest };
  const give = ([item, ch, , mn, mx]: LootRow, p: number): void => {
    if (mn < 0) {
      for (let k = 0; k < Math.max(mx, 1); k++) evaluate(refs.get(-mn) ?? [], refs, mult * p, out, quest, depth + 1);
      return;
    }
    if (ch < 0) quest.add(item);
    const o = out.get(item) ?? [0, 0];
    o[0] = 1 - (1 - o[0]) * (1 - Math.min(1, mult * p));
    o[1] += (mult * p * (mn + Math.max(mx, mn))) / 2;
    out.set(item, o);
  };
  const groups = new Map<number | 'loose', LootRow[]>();
  let loose: LootRow[] = [];
  for (const r of rows) {
    if (!r[2]) { loose.push(r); continue; }
    const g = groups.get(r[2]);
    if (g) g.push(r);
    else groups.set(r[2], [r]);
  }
  // One world-drop reference (34010) lists 33 greens ungrouped, each at 100%, where one is meant to drop:
  // read a table like that as one equal group. Only when every ungrouped item row is at 100%: ordinary
  // creature tables also add up past 100% ungrouped, and their chances are independent.
  const items = loose.filter((r) => r[3] > 0);
  if (items.length > 5 && items.length === loose.length && items.every((r) => r[1] >= 100)) {
    groups.set('loose', items.map((r): LootRow => [r[0], 0, r[2], r[3], r[4]]));
    loose = [];
  }
  for (const r of loose) give(r, Math.min(Math.abs(r[1]), 100) / 100);
  for (const g of groups.values()) {
    const equal = g.filter((r) => r[1] === 0);
    let left = 1;
    for (const r of g) {
      if (r[1] === 0) continue;
      const p = Math.min(Math.abs(r[1]) / 100, left);
      left -= p;
      give(r, p);
    }
    for (const r of equal) give(r, left / equal.length);
  }
  return { out, quest };
}

function evaluateAll(templates: Map<number, LootRow[]>, refs: Map<number, LootRow[]>): Map<number, LootTable> {
  const res = new Map<number, LootTable>();
  for (const [entry, rows] of templates) {
    const { out, quest } = evaluate(rows, refs);
    const t: LootTable = {};
    for (const [item, [p, n]] of out) {
      if (p <= 0) continue;
      t[item] = quest.has(item) ? [round(p, 5), round(n, 5), 1] : [round(p, 5), round(n, 5)];
    }
    res.set(entry, t);
  }
  return res;
}

function countBy(rows: Row[] = [], key: string): Map<number, number> {
  const m = new Map<number, number>();
  for (const r of rows) m.set(num(r[key]), (m.get(num(r[key])) ?? 0) + 1);
  return m;
}

/**
 * Spawn point -> the creatures it can be, each with its share: a point holds one creature, or (id 0) picks one of
 * several, listed for the point itself (creature_spawn_entry: equally often) or for its group (spawn_group_entry: some
 * with a chance, the others equally often, and some with the least and most a group has at a time).
 */
function creaturesOf(rows: (name: string) => Row[]): Map<number, [number, number][]> {
  const listed = new Map<number, number[]>();
  for (const r of rows('creature_spawn_entry')) listed.set(num(r.guid), [...(listed.get(num(r.guid)) ?? []), num(r.entry)]);
  const creatureGroups = new Set(rows('spawn_group').filter((r) => num(r.Type) === 0).map((r) => num(r.Id)));
  const inGroup = new Map<number, number>(), size = new Map<number, number>();
  for (const r of rows('spawn_group_spawn')) if (creatureGroups.has(num(r.Id))) { inGroup.set(num(r.Guid), num(r.Id)); size.set(num(r.Id), (size.get(num(r.Id)) ?? 0) + 1); }
  const members = new Map<number, Row[]>();
  for (const r of rows('spawn_group_entry')) if (creatureGroups.has(num(r.Id))) members.set(num(r.Id), [...(members.get(num(r.Id)) ?? []), r]);
  const shares = new Map([...members].map(([group, list]): [number, [number, number][]] => {
    const n = size.get(group) ?? 1, set = list.reduce((s, r) => s + num(r.Chance), 0) / 100, free = list.filter((r) => !num(r.Chance)).length;
    const part = list.map((r) => {
      const share = num(r.Chance) ? num(r.Chance) / 100 / Math.max(1, set) : Math.max(0, 1 - set) / free;
      return Math.max(num(r.MinCount) / n, Math.min(share, num(r.MaxCount) ? num(r.MaxCount) / n : 1));
    });
    // What a most leaves over goes to those without one.
    const over = 1 - part.reduce((s, x) => s + x, 0), open = list.filter((r) => !num(r.MaxCount)).length;
    return [group, list.map((r, i) => [num(r.Entry), part[i]! + (over > 0 && open && !num(r.MaxCount) ? over / open : 0)])];
  }));
  return new Map(rows('creature').map((r): [number, [number, number][]] => {
    const guid = num(r.guid), own = listed.get(guid);
    return [guid, num(r.id) ? [[num(r.id), 1]] : own ? own.map((id) => [id, 1 / own.length]) : (shares.get(inGroup.get(guid) ?? 0) ?? [])];
  }));
}

/** Spawn point -> the share of the time it's up: a pool or spawn group with a limit keeps only some of its points alive
 *  (one rare among its five spots). Points without a limit aren't listed. */
function aliveOf(rows: (name: string) => Row[]): Map<number, number> {
  const alive = new Map<number, number>(); // spawn point -> share of the time it's up
  const limit = (guid: number, share: number): void => { alive.set(guid, Math.min(alive.get(guid) ?? 1, share)); };
  const groupMax = new Map(rows('spawn_group').filter((r) => num(r.Type) === 0).map((r) => [num(r.Id), num(r.MaxCount)]));
  const groupSize = countBy(rows('spawn_group_spawn'), 'Id');
  for (const r of rows('spawn_group_spawn')) {
    const max = groupMax.get(num(r.Id)) ?? 0;
    if (max > 0) limit(num(r.Guid), max / (groupSize.get(num(r.Id)) ?? 1));
  }
  // A pool lists spawn points (pool_creature) or every spawn of a creature (pool_creature_template).
  const poolMax = new Map(rows('pool_template').map((r) => [num(r.entry), num(r.max_limit)]));
  const guidsOf = new Map<number, number[]>();
  for (const r of rows('creature')) guidsOf.set(num(r.id), [...(guidsOf.get(num(r.id)) ?? []), num(r.guid)]);
  const members = new Map<number, number[]>();
  const add = (pool: number, guids: number[]): void => { members.set(pool, [...(members.get(pool) ?? []), ...guids]); };
  for (const r of rows('pool_creature')) add(num(r.pool_entry), [num(r.guid)]);
  for (const r of rows('pool_creature_template')) add(num(r.pool_entry), guidsOf.get(num(r.id)) ?? []);
  for (const [pool, guids] of members) {
    const max = poolMax.get(pool) ?? 0;
    if (max > 0 && guids.length) for (const guid of guids) limit(guid, max / guids.length);
  }
  return alive;
}

/** Spawn point -> how what stands there moves about, inside instances (those that stand still aren't listed): its own path
 *  (creature_movement), its kind's (creature_movement_template), its group's (spawn_group_formation), or that of the one
 *  it follows (creature_linking). */
function roamsOf(rows: (name: string) => Row[]): Map<number, Roams> {
  const FOLLOWS = 512; // creature_linking's flag
  const path = (list: Row[]): number[] => [...list].sort((a, b) => num(a.Point) - num(b.Point)).flatMap((r) => [r.PositionX, r.PositionY, r.PositionZ].map((v) => round(num(v), 0)));
  const by = (table: string, key: string): Map<number, Row[]> => { const m = new Map<number, Row[]>(); for (const r of rows(table)) if (!num(r.PathId) || key === 'PathId') m.set(num(r[key]), [...(m.get(num(r[key])) ?? []), r]); return m; };
  const own = by('creature_movement', 'Id'), kind = by('creature_movement_template', 'Entry'), shared = by('waypoint_path', 'PathId');
  const formation = new Map(rows('spawn_group_formation').filter((r) => num(r.MovementType) === 2).map((r) => [num(r.Id), num(r.PathId)]));
  const group = new Map(rows('spawn_group_spawn').filter((r) => formation.has(num(r.Id))).map((r) => [num(r.Guid), formation.get(num(r.Id))!]));
  const out = new Map<number, Roams>(), inside = new Set<number>();
  for (const r of rows('creature')) {
    const guid = num(r.guid);
    if (num(r.map) <= 1) continue;
    inside.add(guid);
    const way = num(r.MovementType) === 2 ? (own.get(guid) ?? kind.get(num(r.id))) : group.has(guid) ? shared.get(group.get(guid)!) : undefined;
    if (way && way.length > 1) out.set(guid, path(way)); else if (num(r.MovementType) === 1 && num(r.spawndist) > 0) out.set(guid, round(num(r.spawndist), 0));
  }
  for (const r of rows('creature_linking')) { const led = out.get(num(r.master_guid)); if (num(r.flag) & FOLLOWS && inside.has(num(r.guid)) && Array.isArray(led)) out.set(num(r.guid), led); }
  return out;
}

/**
 * creature -> [typical respawn seconds, how many are up at once], over its spawn points (creaturesOf, aliveOf). Respawn is
 * averaged by kill rate: up-at-once * 3600 / respawn = kills an hour.
 */
function respawnOf(rows: (name: string) => Row[], who: Map<number, [number, number][]>, alive: Map<number, number>): Map<number, [number, number]> {
  const sum = new Map<number, [number, number]>(); // creature -> [up at once, kills an hour]
  for (const r of rows('creature')) {
    const guid = num(r.guid);
    const secs = Math.max(1, (num(r.spawntimesecsmin) + Math.max(num(r.spawntimesecsmax), num(r.spawntimesecsmin))) / 2);
    for (const [id, part] of who.get(guid) ?? []) {
      const share = (alive.get(guid) ?? 1) * part;
      const s = sum.get(id) ?? [0, 0];
      s[0] += share;
      s[1] += (share * 3600) / secs;
      sum.set(id, s);
    }
  }
  return new Map([...sum].filter(([, [live, rate]]) => live > 0 && rate > 0).map(([id, [live, rate]]) => [id, [Math.round((live * 3600) / rate), round(live, 2)]]));
}

/**
 * creature -> typical yards between neighbouring spawn points: for each point the distance to the nearest other
 * point of that creature on the same map, then the median. Points that pick among several creatures count for each.
 */
function gapOf(rows: (name: string) => Row[], who: Map<number, [number, number][]>): Map<number, number> {
  const points = new Map<number, [number, number, number][]>(); // creature -> [map, x, y]
  for (const r of rows('creature')) {
    for (const [id] of who.get(num(r.guid)) ?? []) points.set(id, [...(points.get(id) ?? []), [num(r.map), num(r.position_x), num(r.position_y)]]);
  }
  const out = new Map<number, number>();
  for (const [id, pts] of points) {
    if (pts.length < 2) continue;
    const near: number[] = [];
    // Plenty of points tell the typical spacing: measure from up to 400 of them, against all.
    const step = Math.max(1, Math.floor(pts.length / 400));
    for (let i = 0; i < pts.length; i += step) {
      const [m, x, y] = pts[i]!;
      let best = Infinity;
      for (let j = 0; j < pts.length; j++) {
        if (j === i || pts[j]![0] !== m) continue;
        const d = Math.hypot(pts[j]![1] - x, pts[j]![2] - y);
        if (d > 0.5 && d < best) best = d;
      }
      if (best < Infinity) near.push(best);
    }
    if (!near.length) continue;
    near.sort((a, b) => a - b);
    out.set(id, Math.round(near[Math.floor(near.length / 2)]!));
  }
  return out;
}

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error('usage: npm run classic -- <path to ClassicDB_*.sql.gz>');
  const t = await readDump(file);
  const rows = (name: string): Row[] => t.get(name) ?? [];
  const refs = lootRows(rows('reference_loot_template'));

  const items: Classic['items'] = {};
  for (const r of rows('item_template'))
    items[num(r.entry)] = [num(r.SellPrice), num(r.bonding), num(r.class), num(r.subclass), num(r.Quality), num(r.stackable), String(r.name ?? '')];

  const who = creaturesOf(rows), alive = aliveOf(rows), spawns = new Map<number, number>();
  const onEvent = new Set(rows('game_event_creature').map((r) => num(r.guid)));
  const allEvent = new Map<number, boolean>(); // creature -> every spawn belongs to a world event
  const perMap = new Map<number, Map<number, number>>();
  for (const r of rows('creature')) {
    for (const [id] of who.get(num(r.guid)) ?? []) {
      spawns.set(id, (spawns.get(id) ?? 0) + 1);
      allEvent.set(id, (allEvent.get(id) ?? true) && onEvent.has(num(r.guid)));
      const maps = perMap.get(id) ?? new Map<number, number>();
      maps.set(num(r.map), (maps.get(num(r.map)) ?? 0) + 1);
      perMap.set(id, maps);
    }
  }

  const respawn = respawnOf(rows, who, alive);
  const gaps = gapOf(rows, who);

  const creatureLoot = evaluateAll(lootRows(rows('creature_loot_template')), refs);
  const skinLoot = evaluateAll(lootRows(rows('skinning_loot_template')), refs);
  const creatures: Classic['creatures'] = {};
  for (const r of rows('creature_template')) {
    const e = num(r.Entry);
    const c: ClassicCreature = { gold: [num(r.MinLootGold), num(r.MaxLootGold)], spawns: spawns.get(e) ?? 0, type: num(r.CreatureType), rank: num(r.Rank) };
    if (allEvent.get(e)) c.event = 1;
    const rs = respawn.get(e);
    if (rs) [c.respawn, c.live] = rs;
    const hpMin = num(r.MinLevelHealth), hpMax = Math.max(num(r.MaxLevelHealth), hpMin);
    if (hpMax > 0) c.hp = Math.round((hpMin + hpMax) / 2);
    // Melee damage a second (the weapon's average hit plus attack power, times the damage multiplier, per swing time), and
    // the level: how hard it hits a character fighting it.
    const swing = num(r.MeleeBaseAttackTime) / 1000 || 2;
    const hit = ((num(r.MinMeleeDmg) + num(r.MaxMeleeDmg)) / 2 + (num(r.MeleeAttackPower) / 14) * swing) * (num(r.DamageMultiplier) || 1);
    if (hit > 0) c.dps = Math.round(hit / swing);
    c.level = Math.round((num(r.MinLevel) + num(r.MaxLevel)) / 2);
    const gap = gaps.get(e);
    if (gap !== undefined) c.gap = gap;
    const loot = creatureLoot.get(num(r.LootId));
    if (loot) c.loot = loot;
    const skin = skinLoot.get(num(r.SkinningLootId));
    if (skin) c.skin = skin;
    const maps = perMap.get(e);
    if (maps) c.map = [...maps].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    creatures[e] = c;
  }

  const goLoot = evaluateAll(lootRows(rows('gameobject_loot_template')), refs);
  const objSpawns = countBy(rows('gameobject'), 'id');
  const objects: Classic['objects'] = {};
  for (const r of rows('gameobject_template')) {
    if (num(r.type) !== 3) continue;
    const loot = goLoot.get(num(r.data1));
    if (!loot) continue;
    const o: ClassicObject = { name: String(r.name ?? ''), loot, lock: num(r.data0), spawns: objSpawns.get(num(r.entry)) ?? 0 };
    // How many times it can be looted before it's gone (a mining vein takes several swings): data4..data5.
    if (num(r.data5) > 1) o.uses = [Math.max(1, num(r.data4)), num(r.data5)];
    objects[num(r.entry)] = o;
  }

  // Where every lootable object spawns, and the pools that decide how many of a group are up at once (herb and ore
  // nodes: a zone's spots for one herb form pools that keep only some of them up). For herb and mining routes.
  const poolOf = new Map(rows('pool_gameobject').map((r) => [num(r.guid), num(r.pool_entry)]));
  const nodes: Classic['nodes'] = {};
  for (const r of rows('gameobject')) {
    const id = num(r.id);
    if (!objects[id]) continue;
    (nodes[id] ??= []).push([num(r.map), round(num(r.position_x), 1), round(num(r.position_y), 1), round(num(r.position_z), 1), num(r.spawntimesecsmin), poolOf.get(num(r.guid)) ?? 0]);
  }
  const used = new Set(Object.values(nodes).flat().map((n) => n[5]).filter(Boolean));
  const mother = new Map(rows('pool_pool').map((r) => [num(r.pool_id), num(r.mother_pool)]));
  for (let grew = true; grew;) { grew = false; for (const p of [...used]) { const m = mother.get(p); if (m && !used.has(m)) { used.add(m); grew = true; } } }
  const pools: Classic['pools'] = {};
  for (const r of rows('pool_template')) if (used.has(num(r.entry))) pools[num(r.entry)] = [num(r.max_limit), mother.get(num(r.entry)) ?? 0];

  const fishing = Object.fromEntries(evaluateAll(lootRows(rows('fishing_loot_template')), refs));

  // Items a profession makes (a spell with reagents that creates an item): not farmed.
  const crafted = new Set<number>();
  for (const r of rows('spell_template')) {
    if (num(r.Reagent1) <= 0) continue;
    if ([1, 2, 3].some((k) => num(r[`Effect${k}`]) === 24))
      for (const k of [1, 2, 3]) if (num(r[`EffectItemType${k}`]) > 0) crafted.add(num(r[`EffectItemType${k}`]));
  }
  // Items vendors sell with unlimited stock: buying beats farming.
  const vendor = new Set<number>();
  for (const r of [...rows('npc_vendor'), ...rows('npc_vendor_template')]) if (num(r.maxcount) === 0) vendor.add(num(r.item));

  // Every creature spawn inside an instance (any map but the two continents): where each mob stands in a dungeon or
  // raid, for telling Dire Maul's wings apart and for drawing a dungeon's packs.
  const inside: Classic['inside'] = {}, roams = roamsOf(rows);
  for (const r of rows('creature')) {
    const map = num(r.map);
    if (map === 0 || map === 1) continue;
    // A spawn point that picks one of several creatures, or is one of several a boss picks from, counts in part.
    const how = roams.get(num(r.guid));
    for (const [id, share] of who.get(num(r.guid)) ?? []) {
      const at: Classic['inside'][string][number] = [map, round(num(r.position_x), 1), round(num(r.position_y), 1), round(num(r.position_z), 1), round(share * (alive.get(num(r.guid)) ?? 1), 3)];
      if (how !== undefined) at.push(how);
      (inside[id] ??= []).push(at);
    }
  }

  // Objects inside instances that aren't looted but clicked (quest givers, and what a quest has you use).
  const clicked = new Map(rows('gameobject_template').filter((r) => [2, 3, 10].includes(num(r.type)) && !objects[num(r.entry)]).map((r) => [num(r.entry), String(r.name ?? '')]));
  const fixtures: Classic['fixtures'] = {};
  for (const r of rows('gameobject')) {
    const map = num(r.map), id = num(r.id), name = clicked.get(id);
    if (map > 1 && name !== undefined) (fixtures[id] ??= [name, []])[1].push([map, round(num(r.position_x), 1), round(num(r.position_y), 1), round(num(r.position_z), 1)]);
  }

  const out: Classic = {
    items, creatures, objects, nodes, inside, fixtures, pools, fishing,
    crafted: [...crafted].sort((a, b) => a - b),
    vendor: [...vendor].sort((a, b) => a - b),
  };
  writeJson(CLASSIC_FILE, out);
  console.log(`classic: ${Object.keys(items).length} items, ${Object.keys(creatures).length} creatures, ${Object.keys(objects).length} objects -> ${CLASSIC_FILE}`);
}

await main();
