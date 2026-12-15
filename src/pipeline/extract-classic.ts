// One-off: turn the CMaNGOS classic-db SQL dump into source/classic.json.gz (committed; 1.12 data never changes).
// Reads the dump's INSERT statements directly, no database needed.
//
//   git clone --depth 1 https://github.com/cmangos/classic-db
//   npm run classic -- classic-db/Full_DB/ClassicDB_1_12_1_z2815.sql.gz
import fs from 'node:fs';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { CLASSIC_FILE, type Classic, type ClassicCreature, type ClassicObject, type LootTable } from './lib/classic.ts';
import { round, writeJson } from './lib/util.ts';

type Value = string | number | null;
type Row = Record<string, Value>;

const WANT = new Set([
  'item_template', 'creature', 'creature_template', 'game_event_creature', 'gameobject', 'gameobject_template',
  'spell_template', 'npc_vendor', 'npc_vendor_template', 'creature_loot_template', 'skinning_loot_template',
  'gameobject_loot_template', 'fishing_loot_template', 'reference_loot_template',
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

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error('usage: npm run classic -- <path to ClassicDB_*.sql.gz>');
  const t = await readDump(file);
  const rows = (name: string): Row[] => t.get(name) ?? [];
  const refs = lootRows(rows('reference_loot_template'));

  const items: Classic['items'] = {};
  for (const r of rows('item_template'))
    items[num(r.entry)] = [num(r.SellPrice), num(r.bonding), num(r.class), num(r.subclass), num(r.Quality), num(r.stackable), String(r.name ?? '')];

  const spawns = countBy(rows('creature'), 'id');
  const onEvent = new Set(rows('game_event_creature').map((r) => num(r.guid)));
  const allEvent = new Map<number, boolean>(); // creature -> every spawn belongs to a world event
  const perMap = new Map<number, Map<number, number>>();
  for (const r of rows('creature')) {
    const id = num(r.id);
    allEvent.set(id, (allEvent.get(id) ?? true) && onEvent.has(num(r.guid)));
    const maps = perMap.get(id) ?? new Map<number, number>();
    maps.set(num(r.map), (maps.get(num(r.map)) ?? 0) + 1);
    perMap.set(id, maps);
  }

  const creatureLoot = evaluateAll(lootRows(rows('creature_loot_template')), refs);
  const skinLoot = evaluateAll(lootRows(rows('skinning_loot_template')), refs);
  const creatures: Classic['creatures'] = {};
  for (const r of rows('creature_template')) {
    const e = num(r.Entry);
    const c: ClassicCreature = { gold: [num(r.MinLootGold), num(r.MaxLootGold)], spawns: spawns.get(e) ?? 0, type: num(r.CreatureType), rank: num(r.Rank) };
    if (allEvent.get(e)) c.event = 1;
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
    objects[num(r.entry)] = o;
  }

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

  const out: Classic = {
    items, creatures, objects, fishing,
    crafted: [...crafted].sort((a, b) => a - b),
    vendor: [...vendor].sort((a, b) => a - b),
  };
  writeJson(CLASSIC_FILE, out);
  console.log(`classic: ${Object.keys(items).length} items, ${Object.keys(creatures).length} creatures, ${Object.keys(objects).length} objects -> ${CLASSIC_FILE}`);
}

await main();
