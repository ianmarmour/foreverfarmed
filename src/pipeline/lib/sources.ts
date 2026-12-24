// Downloads and parses the upstream WoW Forever data the loot build is made from. Every file is cached in
// state/src and fetched again only when it changed upstream (ETag), so an hourly run costs a few requests.
//
//   wago.tools           WoW Forever's own client tables (items, names in every language, zones, locks), newest build
//   QuestieDB            Forever NPCs (levels, rank, spawns, faction) and which NPCs and objects drop each item
//   Forever Drop Tables  loot players recorded in Forever: per-mob kills, corpses, drops, coin, skinning
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fetchRetry, logger, sleep } from './util.ts';

export const LOCALES = { de: 'deDE', es: 'esES', fr: 'frFR', pt: 'ptBR', ru: 'ruRU', ko: 'koKR', zh: 'zhCN', tw: 'zhTW' } as const;
export type Lang = keyof typeof LOCALES;
export const LANGS = Object.keys(LOCALES) as Lang[];

const QUESTIE = 'https://raw.githubusercontent.com/Questie/QuestieDB/master/';
const DROPTABLES = 'https://raw.githubusercontent.com/valcheffnet/DropTables/main/data/';
const GATHERMATE = 'https://raw.githubusercontent.com/Nevcairiel/';
const EGLINK = 'https://raw.githubusercontent.com/JIVESCORP/eg-link-output-wowf/main/data/';
const NORGANNON = 'https://raw.githubusercontent.com/zmarotrix/NorgannonDB/main/data/';
const WAGO = 'https://wago.tools';
const WAGO_TABLES = ['ItemSparse', 'Item', 'AreaTable', 'UiMap', 'Lock', 'FactionTemplate', 'ItemAppearance', 'ItemModifiedAppearance'] as const;
type WagoTable = (typeof WAGO_TABLES)[number];
const WAGO_REFRESH = 20 * 3600 * 1000; // download again (for new hotfixes) about once a day
const log = logger('sources');

export type CsvRow = Record<string, string>;
export type Wago = Record<WagoTable, CsvRow[]> & { build: string; loc: Record<Lang, CsvRow[]> };

/** A Lua value as QuestieDB writes it. */
export type Lua = null | boolean | number | string | Lua[] | { [k: string]: Lua };

/** QuestieDB npc row (1-based keys in Lua, 0-based here): name, minHp, maxHp, minLevel, maxLevel, rank, spawns, waypoints, zone, questStarts, questEnds, faction, friendlyTo, subName, npcFlags. */
export interface QuestieNpc {
  name: string;
  minLevel: number;
  maxLevel: number;
  rank: number;
  spawns: Record<string, number[][]>;
  zone: number;
  friendlyTo: string | null;
  subName: string;
  /** most health (0: not known) */
  hp: number;
  /** faction template (0: not known) */
  faction: number;
}
/** NorgannonDB's Forever NPC record: QuestieDB's, plus what its players recorded where QuestieDB has nothing (the new
 *  zones' NPCs), and respawn timers. */
export interface NorgannonNpc {
  name: string;
  minLevel: number;
  maxLevel: number;
  rank: number;
  /** area id -> [x %, y %] */
  spawns: Record<string, number[][]>;
  zone: number;
  /** "A", "H" or "AH": the factions it's friendly to (null: neither) */
  friendlyTo: string | null;
  /** faction template, when known (0: not known) */
  faction: number;
  /** seconds (0: not known) */
  respawn: number;
}
export interface QuestieItem {
  npcDrops: number[];
  objectDrops: number[];
  requiredLevel: number;
  vendors: number[];
}
export interface QuestieObject {
  name: string;
  spawns: Record<string, number[][]>;
}
export interface Questie {
  npc: Map<number, QuestieNpc>;
  item: Map<number, QuestieItem>;
  obj: Map<number, QuestieObject>;
  npcLoc: Record<Lang, Map<number, string>>;
  itemLoc: Record<Lang, Map<number, string>>;
}

export interface DropBucket {
  kills?: number;
  lootable?: number;
  opened?: number;
  items?: Record<string, { drops?: number; qty?: number }>;
  money?: { copper?: number; drops?: number };
}
export interface DropMob {
  name?: string;
  minLevel?: number;
  maxLevel?: number;
  maps?: Record<string, number>;
  /** who recorded it: a player's (or import's) id -> its kills */
  from?: Record<string, unknown>;
  buckets?: Record<string, DropBucket>;
  skins?: { skinned?: number; items?: Record<string, { drops: number; qty?: number }> };
}
export interface DropTables {
  built: string;
  submissions: number;
  mobs: Record<string, DropMob>;
  questItems: Set<number>;
}

export class Sources {
  readonly dir: string;
  private readonly etagFile: string;
  private readonly etags: Record<string, string>;
  readonly hash = crypto.createHash('sha256');

  constructor(dir: string) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.etagFile = path.join(dir, 'etags.json');
    this.etags = fs.existsSync(this.etagFile) ? (JSON.parse(fs.readFileSync(this.etagFile, 'utf8')) as Record<string, string>) : {};
  }

  /** Fetch url into the cache (conditional on its ETag) and return its text. Falls back to the cached copy on errors. */
  async get(url: string, name: string, required = true): Promise<string | null> {
    const file = path.join(this.dir, name);
    const have = fs.existsSync(file);
    const etag = this.etags[name];
    try {
      const res = await fetchRetry(url, { headers: have && etag ? { 'If-None-Match': etag } : {} });
      if (res.status !== 304) {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = Buffer.from(await res.arrayBuffer());
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, body);
        const tag = res.headers.get('etag');
        if (tag) this.etags[name] = tag;
        fs.writeFileSync(this.etagFile, JSON.stringify(this.etags));
        log(`downloaded ${name} (${(body.length / 1e6).toFixed(1)} MB)`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (have) log(`${name}: ${msg}, using the cached copy`);
      else if (!required) {
        log(`${name}: ${msg}, skipped`);
        return null;
      } else throw new Error(`${url}: ${msg}`);
    }
    const text = fs.readFileSync(file, 'utf8');
    this.hash.update(name).update(text);
    return text;
  }

  /**
   * WoW Forever client tables from wago.tools for the newest Forever build (product "wowf"), with the hotfixes
   * Blizzard pushed since applied (that's where most item rows and every newly added item live). Hotfixes arrive
   * between builds, so the tables are downloaded again once a day.
   */
  async wago(): Promise<Wago> {
    let build: string | undefined;
    try {
      const res = await fetchRetry(`${WAGO}/api/builds`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const builds = (await res.json()) as { wowf?: { version: string }[] };
      build = builds.wowf?.[0]?.version;
    } catch (e) {
      log(`wago.tools builds: ${e instanceof Error ? e.message : e}`);
    }
    const base = path.join(this.dir, 'wago');
    // A build is cached once every table is there (a table added since is downloaded with the rest).
    const stamp = (b: string): { hotfixes: boolean; at: number } | null => {
      if (WAGO_TABLES.some((t) => !fs.existsSync(path.join(base, b, t + '.csv')))) return null;
      try {
        return JSON.parse(fs.readFileSync(path.join(base, b, 'complete.json'), 'utf8')) as { hotfixes: boolean; at: number };
      } catch {
        return null;
      }
    };
    const cached = fs.existsSync(base) ? fs.readdirSync(base).filter((b) => stamp(b)?.hotfixes).sort(cmpBuild) : [];
    build ??= cached.at(-1);
    if (!build) throw new Error('no WoW Forever build on wago.tools and none cached');
    const st = stamp(build);
    if (st?.hotfixes && Date.now() - st.at < WAGO_REFRESH) return this.wagoFrom(build);

    const dir = path.join(base, build + '.tmp');
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const want: [string, string][] = [...WAGO_TABLES.map((t): [string, string] => [t, '']), ...Object.values(LOCALES).map((l): [string, string] => ['ItemSparse', l])];
      for (const [table, loc] of want) {
        const res = await fetchRetry(`${WAGO}/db2/${table}/csv?build=${build}${loc ? `&locale=${loc}` : ''}&useHotfixes`);
        if (!res.ok) throw new Error(`${table} ${loc}: HTTP ${res.status}`);
        const body = await res.text();
        if (!body.startsWith('ID,') && !body.startsWith('Name_lang,')) throw new Error(`${table} ${loc}: not a CSV`);
        fs.writeFileSync(path.join(dir, `${table}${loc ? '.' + loc : ''}.csv`), body);
        log(`wago ${build} ${table}${loc ? ' ' + loc : ''} (${(body.length / 1e6).toFixed(1)} MB)`);
        await sleep(500);
      }
      fs.writeFileSync(path.join(dir, 'complete.json'), JSON.stringify({ hotfixes: true, at: Date.now() }));
      for (const old of fs.readdirSync(base)) if (old !== build + '.tmp') fs.rmSync(path.join(base, old), { recursive: true, force: true });
      fs.renameSync(dir, path.join(base, build));
      return this.wagoFrom(build);
    } catch (e) {
      fs.rmSync(dir, { recursive: true, force: true });
      const prev = st?.hotfixes ? build : cached.at(-1);
      if (!prev) throw e;
      log(`wago.tools download failed (${e instanceof Error ? e.message : e}), using the cached tables of ${prev}`);
      return this.wagoFrom(prev);
    }
  }

  private wagoFrom(build: string): Wago {
    const dir = path.join(this.dir, 'wago', build);
    const read = (name: string): CsvRow[] => {
      const text = fs.readFileSync(path.join(dir, name + '.csv'), 'utf8');
      this.hash.update(name).update(text);
      return parseCsv(text);
    };
    const loc = {} as Record<Lang, CsvRow[]>;
    for (const lang of LANGS) loc[lang] = read(`ItemSparse.${LOCALES[lang]}`);
    return { build, loc, ItemSparse: read('ItemSparse'), Item: read('Item'), AreaTable: read('AreaTable'), UiMap: read('UiMap'), Lock: read('Lock'), FactionTemplate: read('FactionTemplate'), ItemAppearance: read('ItemAppearance'), ItemModifiedAppearance: read('ItemModifiedAppearance') };
  }

  /** GatherMate2_Data's WoW Forever herb and ore positions (Lua: zone uiMapID -> packed coordinate -> node id; taken
   *  from Wowhead's map pins), and GatherMate2's own table of node ids by name. */
  async gathermate(): Promise<{ herbs: string; ores: string; names: string }> {
    const g = async (p: string, name: string): Promise<string> => (await this.get(GATHERMATE + p, `gathermate/${name}`))!;
    return {
      herbs: await g('GatherMate2_Data/master/forever/HerbalismData.lua', 'HerbalismData.lua'),
      ores: await g('GatherMate2_Data/master/forever/MiningData.lua', 'MiningData.lua'),
      names: await g('GatherMate2/master/Constants.lua', 'Constants.lua'),
    };
  }

  /** NorgannonDB's Forever NPCs (GPL-3.0): packed records `R(id, "name", [[key=value,...]])` in data/npcs.lua. */
  async norgannon(): Promise<Map<number, NorgannonNpc>> {
    const text = (await this.get(NORGANNON + 'npcs.lua', 'norgannon/npcs.lua'))!;
    const out = new Map<number, NorgannonNpc>();
    const head = /R\((\d+),"((?:[^"\\]|\\.)*)",\[\[/g;
    for (let m = head.exec(text); m; m = head.exec(text)) {
      const end = text.indexOf(']])', head.lastIndex);
      if (end < 0) break;
      const f = new LuaParser(`{${text.slice(head.lastIndex, end)}}`, 0).value() as Record<string, Lua>;
      head.lastIndex = end;
      const reaction = typeof f.reaction === 'string' && f.reaction ? f.reaction : null;
      out.set(+m[1]!, {
        name: m[2]!.replace(/\\(.)/g, '$1'), minLevel: n(f.minLevel), maxLevel: n(f.maxLevel), rank: n(f.rank), spawns: spawns(f.spawns),
        zone: n(f.zone), friendlyTo: reaction, faction: n(f.factionTemplate), respawn: n(f.respawn),
      });
    }
    return out;
  }

  async questie(): Promise<Questie> {
    const get = async (p: string): Promise<string> => (await this.get(QUESTIE + p, 'questie/' + p.split('/').slice(-2).join('_')))!;
    const rows = (text: string, name: string): Map<number, Lua[]> => {
      const start = text.indexOf(`QuestieDB.${name} = [[return`);
      if (start < 0) throw new Error(`QuestieDB: ${name} not found`);
      return entries(new LuaParser(text, text.indexOf('{', start)).value());
    };
    const npc = new Map<number, QuestieNpc>();
    for (const [id, r] of rows(await get('data/Forever/foreverNpcDB.lua'), 'npcData'))
      npc.set(id, {
        name: str(r[0]), minLevel: n(r[3]), maxLevel: n(r[4]), rank: n(r[5]), spawns: spawns(r[6]), zone: n(r[8]),
        friendlyTo: typeof r[12] === 'string' && r[12] ? r[12] : null, subName: str(r[13]), hp: Math.max(n(r[1]), n(r[2])), faction: n(r[11]),
      });
    const item = new Map<number, QuestieItem>();
    for (const [id, r] of rows(await get('data/Forever/foreverItemDB.lua'), 'itemData'))
      item.set(id, { npcDrops: nums(r[1]), objectDrops: nums(r[2]), requiredLevel: n(r[9]), vendors: nums(r[13]) });
    const obj = new Map<number, QuestieObject>();
    for (const [id, r] of rows(await get('data/Forever/foreverObjectDB.lua'), 'objectData')) obj.set(id, { name: str(r[0]), spawns: spawns(r[3]) });

    const npcLoc = {} as Record<Lang, Map<number, string>>;
    const itemLoc = {} as Record<Lang, Map<number, string>>;
    const names = (text: string | null): Map<number, string> => {
      const m = new Map<number, string>();
      const start = text?.indexOf('[[return') ?? -1;
      if (!text || start < 0) return m;
      for (const [id, v] of entries(new LuaParser(text, text.indexOf('{', start)).value())) {
        const name = Array.isArray(v) ? v[0] : v;
        if (typeof name === 'string' && name) m.set(id, name);
      }
      return m;
    };
    for (const lang of LANGS) {
      const loc = LOCALES[lang];
      npcLoc[lang] = names(await this.get(QUESTIE + `l10n/Forever/lookupNpcs/${loc}.lua`, `questie/npc_${loc}.lua`, false));
      itemLoc[lang] = names(await this.get(QUESTIE + `l10n/Forever/lookupItems/${loc}.lua`, `questie/item_${loc}.lua`, false));
    }
    return { npc, item, obj, npcLoc, itemLoc };
  }

  async dropTables(): Promise<DropTables> {
    const shared = JSON.parse((await this.get(DROPTABLES + 'shared.json', 'droptables/shared.json'))!) as Omit<DropTables, 'questItems'>;
    const quest = await this.get(DROPTABLES + 'quest-items.json', 'droptables/quest-items.json', false);
    return { ...shared, questItems: new Set(quest ? (JSON.parse(quest) as { items: number[] }).items : []) };
  }

  /** What gathering gave players on each build of the live game, newest first: node object -> [gathers, item -> units].
   *  Recorded by EG Link (Efficient Games, CC BY 4.0). Only the builds from `since` on. */
  async gathers(since: string): Promise<[string, Map<number, [number, Map<number, number>]>][]> {
    const index = await this.get(EGLINK + 'index.json', 'eglink/index.json', false);
    if (!index) return [];
    const builds = Object.entries((JSON.parse(index) as { products: { wowf?: Record<string, { loot?: unknown }> } }).products.wowf ?? {})
      .filter(([b, sets]) => sets.loot && cmpBuild(b, since) >= 0).map(([b]) => b).sort(cmpBuild).reverse();
    const out: [string, Map<number, [number, Map<number, number>]>][] = [];
    for (const b of builds.slice(0, 8)) {
      const text = await this.get(`${EGLINK}wowf/${b}/loot.json`, `eglink/${b}.json`, false);
      if (!text) continue;
      const nodes = new Map<number, [number, Map<number, number>]>();
      // "object:<id>|spell:<gathering spell>", and the same with "|group"
      for (const [key, w] of Object.entries((JSON.parse(text) as { sources: Record<string, { windows: number; items?: Record<string, { quantity?: number }> }> }).sources)) {
        const id = /^object:(\d+)\|spell:/.exec(key)?.[1];
        if (!id) continue;
        const at = nodes.get(+id) ?? nodes.set(+id, [0, new Map()]).get(+id)!;
        at[0] += w.windows;
        for (const [item, x] of Object.entries(w.items ?? {})) at[1].set(+item, (at[1].get(+item) ?? 0) + (x.quantity ?? 0));
      }
      out.push([b, nodes]);
    }
    return out;
  }

  digest(): string {
    return this.hash.digest('hex').slice(0, 16);
  }
}

function cmpBuild(a: string, b: string): number {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

const n = (v: Lua | undefined): number => (typeof v === 'number' ? v : 0);
const str = (v: Lua | undefined): string => (typeof v === 'string' ? v : '');
const nums = (v: Lua | undefined): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []);
function spawns(v: Lua | undefined): Record<string, number[][]> {
  const out: Record<string, number[][]> = {};
  if (v && typeof v === 'object' && !Array.isArray(v))
    for (const [zone, pts] of Object.entries(v)) out[zone] = Array.isArray(pts) ? pts.filter(Array.isArray).map((p) => nums(p)) : [];
  return out;
}
/** A Lua table keyed by numeric ids into id -> row (rows as 0-based arrays). */
function entries(v: Lua): Map<number, Lua[]> {
  const m = new Map<number, Lua[]>();
  const rowOf = (r: Lua): Lua[] => {
    if (Array.isArray(r)) return r;
    if (r && typeof r === 'object') {
      const arr: Lua[] = [];
      for (const [k, x] of Object.entries(r)) if (/^\d+$/.test(k)) arr[+k - 1] = x;
      return arr;
    }
    return [r];
  };
  if (Array.isArray(v)) v.forEach((r, i) => r !== null && m.set(i + 1, rowOf(r)));
  else if (v && typeof v === 'object') for (const [k, r] of Object.entries(v)) if (/^\d+$/.test(k)) m.set(+k, rowOf(r));
  return m;
}

/** RFC 4180 CSV (quoted fields, "" escapes, newlines inside quotes) into objects keyed by the header. */
export function parseCsv(text: string): CsvRow[] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = ''; rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const head = rows.shift() ?? [];
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, j) => [h, r[j] ?? ''])));
}

/**
 * Lua table literals as data: strings, numbers, nil, booleans and tables. A table with only positional values
 * becomes an array (nil kept as null so positions hold); one with keys becomes an object. Nothing is executed.
 */
class LuaParser {
  private readonly s: string;
  private i: number;
  constructor(s: string, i: number) {
    this.s = s;
    this.i = i;
  }
  private ws(): void {
    const s = this.s;
    for (;;) {
      const c = s.charCodeAt(this.i);
      if (c === 32 || c === 9 || c === 10 || c === 13) this.i++;
      else if (c === 45 && s.charCodeAt(this.i + 1) === 45) {
        const e = s.indexOf('\n', this.i);
        this.i = e < 0 ? s.length : e + 1;
      } else return;
    }
  }
  value(): Lua {
    this.ws();
    const s = this.s, c = s[this.i];
    if (c === '{') return this.table();
    if (c === '"' || c === "'") return this.string();
    for (const [word, v] of [['nil', null], ['true', true], ['false', false]] as const)
      if (s.startsWith(word, this.i)) { this.i += word.length; return v; }
    const m = /^-?(?:0x[0-9a-fA-F]+|\d*\.?\d+(?:[eE][-+]?\d+)?)/.exec(s.slice(this.i, this.i + 40));
    if (!m) throw new Error(`Lua: unexpected "${s.slice(this.i, this.i + 30)}" at ${this.i}`);
    this.i += m[0].length;
    return Number(m[0]);
  }
  private string(): string {
    const s = this.s, quote = s[this.i++];
    let out = '';
    for (;;) {
      const c = s[this.i++];
      if (c === undefined) throw new Error('Lua: unterminated string');
      if (c === quote) return out;
      if (c !== '\\') { out += c; continue; }
      const e = s[this.i++] ?? '';
      if (e === 'n') out += '\n';
      else if (e === 't') out += '\t';
      else if (/\d/.test(e)) {
        let d = e;
        while (d.length < 3 && /\d/.test(s[this.i] ?? '')) d += s[this.i++];
        out += String.fromCharCode(+d);
      } else out += e;
    }
  }
  private table(): Lua {
    this.i++; // {
    const arr: Lua[] = [];
    let obj: Record<string, Lua> | null = null;
    for (;;) {
      this.ws();
      const s = this.s;
      if (s[this.i] === '}') { this.i++; break; }
      let key: string | undefined;
      if (s[this.i] === '[') {
        this.i++;
        key = String(this.value());
        this.ws();
        this.i++; // ]
        this.ws();
        this.i++; // =
      } else {
        const m = /^[A-Za-z_]\w*\s*=(?!=)/.exec(s.slice(this.i, this.i + 64));
        if (m) { key = m[0].replace(/\s*=$/, ''); this.i += m[0].length; }
      }
      const v = this.value();
      if (key === undefined) arr.push(v);
      else (obj ??= {})[key] = v;
      this.ws();
      if (s[this.i] === ',' || s[this.i] === ';') this.i++;
    }
    if (!obj) return arr;
    arr.forEach((v, j) => { obj[j + 1] = v; });
    return obj;
  }
}
