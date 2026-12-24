// AllTheThings' hand-curated WoW Forever database (MIT, https://github.com/ATTWoWAddon/AllTheThings): which creatures
// and objects drop each item, the Forever-only creatures and where they are, and items never put in the game.
// Fetched as a ~30 MB sparse git checkout of just the database sources. ATT's build directives (`-- #if ...`) are
// applied the way ATT's own parser does for its Forever build (.contrib/src/Parser/Program.cs, ProcessContent), with
// the tags and patch from ATT's .contrib/.db/forever/.config/forever.config. The files are only read as text:
// none of their code is run. The result is cached per commit.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { logger } from './util.ts';

const SCAN_VERSION = 2;
const REPO = 'https://github.com/ATTWoWAddon/AllTheThings.git';
const SPARSE = ['/.contrib/.db/shared/', '/.contrib/.db/forever/', '!/.contrib/.db/forever/.config/', '/.contrib/.db/forever/.config/forever.config'];
const log = logger('att');
const git = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

export interface Att {
  /** creature -> [name, {uiMap: points}, instance name] */
  npc: Record<string, [string | null, Record<string, number>, string | null]>;
  /** item -> creatures that drop it */
  drop: Record<string, number[]>;
  /** item -> objects that hold it */
  odrop: Record<string, number[]>;
  /** items listed as never implemented */
  nyi: Record<string, 1>;
  files: number;
  commit: string | null;
  v: number;
}

export const EMPTY_ATT: Att = { npc: {}, drop: {}, odrop: {}, nyi: {}, files: 0, commit: null, v: SCAN_VERSION };

export function loadAtt(stateDir: string): Att {
  const dir = path.join(stateDir, 'att');
  const outFile = path.join(stateDir, 'att.json');
  let commit: string | null = null;
  try {
    if (!fs.existsSync(path.join(dir, '.git'))) {
      fs.rmSync(dir, { recursive: true, force: true });
      git(stateDir, 'clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', REPO, dir);
    } else {
      git(dir, 'fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', 'HEAD');
      git(dir, 'reset', '-q', '--hard', 'FETCH_HEAD');
    }
    git(dir, 'sparse-checkout', 'set', '--no-cone', ...SPARSE);
    commit = git(dir, 'rev-parse', 'HEAD');
  } catch (e) {
    log(`git: ${(e instanceof Error ? e.message : String(e)).split('\n')[0]}`);
  }
  if (fs.existsSync(outFile)) {
    const prev = JSON.parse(fs.readFileSync(outFile, 'utf8')) as Att;
    if (prev.v === SCAN_VERSION && (!commit || prev.commit === commit)) return prev;
  }
  if (!commit) {
    log('no AllTheThings data: skipped');
    return EMPTY_ATT;
  }
  const root = path.join(dir, '.contrib/.db');
  const pre = new Preprocessor(readConfig(path.join(root, 'forever/.config/forever.config')));
  const shared = luaFiles(path.join(root, 'shared'));
  const forever = luaFiles(path.join(root, 'forever')).filter((p) => !p.includes(`${path.sep}.config${path.sep}`) && !p.includes(`${path.sep}.wago${path.sep}`));
  const MAP: Record<string, number> = {};
  for (const p of shared) {
    const text = pre.process(fs.readFileSync(p, 'utf8'));
    for (const m of text.matchAll(/^\s*MAP\.([A-Z0-9_]+(?:\.[A-Z0-9_]+)?)\s*=\s*(\d+)/gm)) if (m[1] && m[2]) MAP[m[1]] = +m[2];
  }
  const out: Att = { npc: {}, drop: {}, odrop: {}, nyi: {}, files: forever.length, commit, v: SCAN_VERSION };
  for (const p of forever) scan(pre.process(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')), MAP, out, p.includes(`${path.sep}.nyi${path.sep}`));
  const live = new Set([...Object.keys(out.drop), ...Object.keys(out.odrop)]);
  for (const id of Object.keys(out.nyi)) if (live.has(id)) delete out.nyi[id];
  fs.writeFileSync(outFile, JSON.stringify(out));
  log(`commit ${commit.slice(0, 7)}: ${forever.length} files, ${Object.keys(out.npc).length} creatures, ${Object.keys(out.drop).length} items with drops, ${Object.keys(out.nyi).length} never implemented`);
  return out;
}

/* ---------- ATT's build directives ---------- */

interface BuildConfig {
  phase: string;
  patch: number[];
  tags: string[];
}

/** ATT's forever.config (JSON with trailing commas). Defaults are its values at the time of writing. */
function readConfig(file: string): BuildConfig {
  const fallback: BuildConfig = { phase: 'FOREVER', patch: [1, 60, 1, 71346], tags: ['ANYCLASSIC', 'FOREVER', 'CAMELOT', 'CLASSIC', 'CRIEVE', 'EXPLORATION', 'OBJECTIVES', 'NOSIMPLIFY'] };
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8').replace(/,(\s*[}\]])/g, '$1')) as { DataPhase?: string; DataPatch?: number[]; PreProcessorTags?: string[] };
    return { phase: c.DataPhase ?? fallback.phase, patch: c.DataPatch ?? fallback.patch, tags: c.PreProcessorTags ?? fallback.tags };
  } catch {
    log('forever.config not found: using the built-in Forever settings');
    return fallback;
  }
}

/** Framework.FIRST_EXPANSION_PHASE in ATT's parser. */
const FIRST_EXPANSION_PHASE: Record<string, number> = {
  UNKNOWN: 0, CLASSIC: 11, SEASON_OF_DISCOVERY: 16, TBC: 17, WRATH: 30, CATA: 40, MOP: 50, WOD: 60, TRANSMOG: 69,
  LEGION: 70, BFA: 80, SL: 90, DF: 100, TWW: 110, MID: 120, TLT: 130, FOREVER: 16,
};

/** Extensions.ConvertVersion: [1, 60, 1, 71346] -> 16001071346; a lone whole number is a major version. */
function convertVersion(parts: (string | number)[]): number {
  if (!parts.length) return 0;
  if (parts.length === 1) {
    const s = String(parts[0]);
    return s.length === 11 ? Number(s) : Number(s) * 1_000_000 + 100_000;
  }
  const at = (i: number): string => (parts[i] === undefined ? '' : String(parts[i]));
  return Number(`${at(0)}${at(1).padStart(2, '0')}${at(2).padStart(2, '0')}${at(3).padStart(6, '0')}`);
}

/**
 * A port of ATT's ProcessContent: `-- #IF X` / `-- #ELSE` / `-- #ELSEIF X` / `-- #ENDIF` blocks anywhere in a line.
 * The text before a directive is kept (right-trimmed), the rest of the directive's line is dropped, and inactive
 * blocks are left out.
 */
class Preprocessor {
  private readonly tags: Set<string>;
  private readonly phaseName: string;
  private readonly phase: number;
  private readonly version: number;
  private text = '';
  private out: string[] = [];
  private index = 0;

  constructor(cfg: BuildConfig) {
    this.tags = new Set(cfg.tags.map((t) => t.toUpperCase()));
    this.phaseName = cfg.phase.toUpperCase();
    this.phase = FIRST_EXPANSION_PHASE[this.phaseName] ?? 0;
    this.version = convertVersion(cfg.patch);
  }

  process(text: string): string {
    if (!text.includes('-- #')) return text;
    this.text = text;
    this.out = [];
    const length = text.length;
    let prev = 0;
    this.index = 0;
    while (prev < length && prev > -1 && (this.index = text.indexOf('-- #', prev)) > -1) {
      this.out.push(text.slice(prev, this.index).trimEnd());
      const command = this.readCommand();
      if (command[0] === 'IF') this.block(command, true);
      prev = this.index;
    }
    if (prev > -1 && prev < length) this.out.push(text.slice(prev));
    return this.out.join('');
  }

  /** Reads the directive at this.index (just at "-- #") and moves this.index to the end of its line (or -1). */
  private readCommand(): string[] {
    const start = this.index + 4;
    const nl = this.text.indexOf('\n', start);
    this.index = nl;
    return this.text.slice(start, nl > 0 ? nl : this.text.length).trim().toUpperCase().split(' ');
  }

  /** ProcessInternalCommandBlock: returns true when the block ended at an ENDIF (or a branch of it did). */
  private block(command: string[], write: boolean): boolean {
    const length = this.text.length;
    if (this.index < 0) this.index = length;
    let prev = this.index;
    const satisfied = this.test(command);
    while (prev < length && (this.index = this.text.indexOf('-- #', prev)) > -1) {
      if (satisfied && write) this.out.push(this.text.slice(prev, this.index).trimEnd());
      const next = this.readCommand();
      if (this.index < 0) this.index = length;
      switch (next[0]) {
        case 'IF':
          this.block(next, write && satisfied);
          prev = this.index;
          break;
        case 'ELSE':
        case 'ELIF':
        case 'ELSEIF':
          if (this.block(next, write && !satisfied)) return true;
          prev = this.index;
          break;
        default:
          return true;
      }
    }
    this.index = prev;
    return false;
  }

  /** ProcessCommand. */
  private test(command: string[]): boolean {
    const [kind, what, arg] = command;
    if (command.length === 1) return kind === 'ELSE';
    if (what === undefined) return false;
    if (this.tags.has(what)) return true;
    switch (what) {
      case 'NOT':
        return !this.test([kind ?? 'IF', ...command.slice(2)]);
      case 'BEFORE':
      case 'AFTER': {
        if (command.length !== 3 || arg === undefined) return false;
        const phase = FIRST_EXPANSION_PHASE[arg];
        const after = phase !== undefined ? this.phase >= phase : this.version >= convertVersion(arg.split('.'));
        return what === 'AFTER' ? after : !after;
      }
      case 'ANYCLASSIC':
      case 'CRIEVE':
        return false;
      default:
        return FIRST_EXPANSION_PHASE[what] !== undefined && this.phaseName === what;
    }
  }
}

/* ---------- reading the data files ---------- */

// Calls whose items are not drops: quest rewards, achievement and objective items, recipes, flight paths...
const BLOCK = new Set(['q', 'ach', 'crit', 'objective', 'fp', 'title', 'r', 'recipe', 'spell', 'mount', 'hqt', 'tur', 'currency', 'faction', 'pvprank', 'exploration', 'visit_exploration', 'CRAFTSMANS_WRIT_QUEST']);
const SKIP_ROOTS = /HiddenQuestTriggers|HiddenAchievementTriggers|HiddenCurrencyTriggers|Uncollectible/;
const TOKEN = /--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*|\[(=*)\[[\s\S]*?\]\2\]|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|0x[0-9a-fA-F]+|\d+(?:\.\d+)?|[A-Za-z_][\w.]*|==|~=|<=|>=|\.\.\.?|\n|[^\s]/g;

interface CallFrame {
  call: true;
  fn: string | null;
  id: number | null;
  arg: number;
  crs: number[];
  line: number;
  map: number | null;
  name: string | null;
  npc?: number;
  coords?: number[];
  cost?: boolean;
  nyi?: boolean;
  hidden?: boolean;
}
interface TableFrame {
  call: false;
  key: string | null;
  parentKey: string | null;
  nums: number[];
  maps: number[];
}
type Frame = CallFrame | TableFrame;

/**
 * Reads one ATT data file as text: tracks the nesting of calls and tables, and records which creature (n, or a
 * header's crs / creatureID) or object (o) each item (i) sits under, the maps creatures are placed on, and the
 * instance they're in. Names come from the comment ATT puts after each entry.
 */
function scan(text: string, MAP: Record<string, number>, out: Att, nyiFile: boolean): void {
  const stack: Frame[] = [];
  let prev: string | null = null, line = 1, lastOpen: CallFrame | null = null, pendingKey: string | null = null;
  const callOf = (): CallFrame | null => {
    for (let k = stack.length - 1; k >= 0; k--) {
      const f = stack[k];
      if (f?.call) return f;
    }
    return null;
  };
  const npcEntry = (id: number): Att['npc'][string] => (out.npc[id] ??= [null, {}, null]);
  const ctx = () => {
    let map: number | null = null, inst: string | null = null, nyi = nyiFile, hidden = false;
    for (let k = stack.length - 1; k >= 0; k--) {
      const f = stack[k];
      if (!f?.call) continue;
      map ??= f.map;
      if (f.fn === 'instanceroot' || f.fn === 'inst') inst ??= f.name;
      if (f.nyi) nyi = true;
      if (f.hidden) hidden = true;
    }
    return { map, inst, nyi, hidden };
  };
  /** The creatures or object an item belongs to. */
  const owner = (): { kind: 'npc' | 'obj'; ids: number[] } | null => {
    for (let k = stack.length - 1; k >= 0; k--) {
      const f = stack[k];
      if (!f?.call) continue;
      if (f.fn && BLOCK.has(f.fn)) return null;
      if (f.fn === 'n' && f.id && f.id > 0) return { kind: 'npc', ids: [f.id] };
      if (f.fn === 'o' && f.id && f.id > 0) return { kind: 'obj', ids: [f.id] };
      if (f.npc) return { kind: 'npc', ids: [f.npc] };
      if (f.crs.length) return { kind: 'npc', ids: f.crs };
    }
    return null;
  };
  const add = (t: Record<string, number[]>, k: number, v: number): void => {
    const l = (t[k] ??= []);
    if (!l.includes(v)) l.push(v);
  };
  const place = (e: Att['npc'][string], map: number | null): void => {
    if (!Object.keys(e[1]).length && map) e[1][map] = 0;
  };
  const mapConst = (t: string): number | undefined => (t.startsWith('MAP.') ? MAP[t.slice(4)] : undefined);

  for (const m of text.matchAll(TOKEN)) {
    const t = m[0];
    if (t === '\n') { line++; continue; }
    if (t.startsWith('--')) {
      // "n(1234, {	-- Name <Title>" names the entry opened on this line
      if (lastOpen && lastOpen.line === line && !lastOpen.name) lastOpen.name = t.replace(/^--\s*/, '').replace(/\s*<.*$/, '').trim() || null;
      line += (t.match(/\n/g) ?? []).length;
      continue;
    }
    if (t[0] === '[' && t.length > 1) { line += (t.match(/\n/g) ?? []).length; prev = 'str'; continue; }
    if (t === '(') {
      const fn = prev && /^[A-Za-z_][\w.]*$/.test(prev) ? prev : null;
      const f: CallFrame = { call: true, fn, id: null, arg: 0, crs: [], line, map: null, name: null };
      stack.push(f);
      lastOpen = f;
      prev = '(';
      continue;
    }
    if (t === '{') {
      const parent = stack.at(-1);
      stack.push({ call: false, key: pendingKey, parentKey: parent && !parent.call ? parent.key : null, nums: [], maps: [] });
      pendingKey = null;
      prev = '{';
      continue;
    }
    if (t === ')' || t === '}') {
      const f = stack.pop();
      if (!f) continue;
      if (!f.call) {
        const o = callOf();
        if (o && f.key === 'crs') o.crs.push(...f.nums);
        const lastMap = f.maps.at(-1);
        if (o && (f.key === 'coord' || f.parentKey === 'coords') && lastMap !== undefined && f.nums.length >= 2) (o.coords ??= []).push(lastMap);
      } else {
        const c = ctx();
        if (f.fn === 'n' && f.id && f.id > 0) {
          const e = npcEntry(f.id);
          e[0] ||= f.name;
          for (const mp of f.coords ?? []) e[1][mp] = (e[1][mp] ?? 0) + 1;
          place(e, c.map);
          e[2] ||= c.inst;
        } else if (f.npc) {
          const e = npcEntry(f.npc);
          e[0] ||= f.name;
          e[2] ||= c.inst;
          place(e, c.map);
        } else if (f.fn === 'i' && f.id && f.id > 0) {
          if (c.nyi) out.nyi[f.id] = 1;
          else if (!c.hidden && !f.cost) {
            const to = owner();
            if (to) for (const id of to.ids) add(to.kind === 'npc' ? out.drop : out.odrop, f.id, id);
            for (const cr of f.crs) add(out.drop, f.id, cr);
          }
        }
        for (const cr of f.crs) {
          const e = npcEntry(cr);
          e[2] ||= c.inst;
          place(e, f.map ?? c.map);
        }
      }
      prev = t;
      continue;
    }
    const top = stack.at(-1);
    if (t === ',') {
      if (top?.call) top.arg++;
      prev = ',';
      continue;
    }
    if (t === '=') { pendingKey = prev; prev = '='; continue; }
    const num = /^\d/.test(t) ? Number(t) : null;
    if (top) {
      const mp = mapConst(t);
      if (top.call) {
        if (top.arg === 0 && num !== null && prev === '(') top.id = num;
        if (mp && (top.fn === 'maproot' || top.fn === 'm')) top.map = mp;
        if (top.fn === 'root' && /NeverImplemented/.test(t)) top.nyi = true;
        if (top.fn === 'root' && SKIP_ROOTS.test(t)) top.hidden = true;
      } else {
        if (num !== null && prev !== '=') top.nums.push(num);
        if (mp) top.maps.push(mp);
      }
      // key = value inside a call's table: cr, creatureID, cost, mapID
      if (prev === '=' && pendingKey) {
        const o = callOf();
        if (o) {
          if ((pendingKey === 'cr' || pendingKey === 'crs') && num !== null) o.crs.push(num);
          if ((pendingKey === 'creatureID' || pendingKey === 'npcID') && num !== null) o.npc = num;
          if (pendingKey === 'cost') o.cost = true;
          if (pendingKey === 'mapID' && (num ?? mp)) o.map = num ?? mp ?? null;
        }
        pendingKey = null;
      }
    }
    prev = t;
  }
}

/** Every .lua file under base, directories walked top-down in case-insensitive order. */
function luaFiles(base: string): string[] {
  if (!fs.existsSync(base)) return [];
  const out: string[] = [];
  const visit = (d: string): void => {
    const ents = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    for (const e of ents) if (e.isFile() && e.name.toLowerCase().endsWith('.lua')) out.push(path.join(d, e.name));
    for (const e of ents) if (e.isDirectory()) visit(path.join(d, e.name));
  };
  visit(base);
  return out;
}

/** What AllTheThings' file for a dungeon says of it: its level, and its boss encounters (the creatures each names; a file
 *  with no encounters yet, as Barrow Deeps', has a section for each boss instead). */
export interface AttDungeon { level: number; bosses: number[] }
const DUNGEON_FILES: Record<string, string> = { 'Sunken Temple': "the temple of atal'hakkar", 'Hyjal Summit': '1.0 - hyjal summit', 'Barrow Deeps': '1.0 - barrow deeps' };
const dungeonFile = (stateDir: string, place: string): string => {
  const file = path.join(stateDir, 'att/.contrib/.db/forever/dungeons & raids', `${DUNGEON_FILES[place] ?? place.toLowerCase().replace(': ', ' - ')}.lua`);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
};
export function attDungeon(stateDir: string, place: string, drops: (id: number) => Set<number> | null = () => null): AttDungeon {
  const text = dungeonFile(stateDir, place);
  if (!text) return { level: 0, bosses: [] };
  const bosses = [...text.matchAll(/\be\(\d+, \{[^\n]*\n\s*(?:creatureID|crs?)\s*=\s*(?:\{([^}]*)\}|(\d+))/g)]
    .flatMap((m) => {
      if (m[2]) return [+m[2]];
      // A fight listed with several mobs: those known to drop none of its items, when another does, are its trash.
      const ids = [...m[1]!.matchAll(/(\d+)\s*,/g)].map((x) => +x[1]!), items = [...text.slice(m.index).split(/^\t\t\}\)/m)[0]!.matchAll(/\bi\((\d+)/g)].map((x) => +x[1]!);
      const gives = ids.filter((id) => { const d = drops(id); return d && items.some((i) => d.has(i)); });
      return gives.length ? ids.filter((id) => gives.includes(id) || !drops(id)) : ids;
    });
  if (!bosses.length) bosses.push(...[...text.matchAll(/^\t\tn\((\d+), \{/gm)].map((m) => +m[1]!));
  return { level: Number(/^\t(?:--\s*)?lvl = (\d+)/m.exec(text)?.[1] ?? 0), bosses: [...new Set(bosses)] };
}

/** The quests a dungeon's file lists, with what each needs: creatures ('n': given by, killed or talked to), objects ('o')
 *  and items ('i'). */
export interface AttQuest { id: number; name: string; needs: ['n' | 'o' | 'i', number][] }
export function attQuests(stateDir: string, place: string): AttQuest[] {
  const text = dungeonFile(stateDir, place), at = text.search(/\bn\(QUESTS, \{/);
  if (at < 0) return [];
  // One quest runs up to the next at the same depth.
  const starts = [...text.slice(at).matchAll(/^(\t+)q\((\d+), \{[^\n]*?--\s*([^\n]+)$/gm)], depth = starts[0]?.[1]!.length;
  return starts.filter((s) => s[1]!.length === depth).map((s, i, all): AttQuest => {
    const part = text.slice(at + s.index, at + (all[i + 1]?.index ?? s.index + 3000)).split(/^\t{2}\}\)/m)[0]!;
    const needs = [...part.matchAll(/\{\s*"([ion])",\s*(\d+)|\b(?:qgs?|crs?)\s*=\s*(?:\{([^}]*)\}|(\d+))/g)].flatMap((m): AttQuest['needs'] =>
      m[1] ? [[m[1] as 'n' | 'o' | 'i', +m[2]!]] : m[4] ? [['n', +m[4]]] : [...m[3]!.matchAll(/(\d+)\s*,/g)].map((x) => ['n', +x[1]!]));
    return { id: +s[2]!, name: s[3]!.replace(/\s*[[(](?:Alliance|Horde|A|H|\d+\/\d+)[\])]/g, '').trim(), needs };
  });
}

/** Names AllTheThings' dungeon files give creatures in their comments ("260152,	-- Frost Elemental"), for the few no source
 *  names. The numbers aren't told apart from item or quest ids: only look up a creature's. */
export function attDungeonNames(stateDir: string): Map<number, string> {
  const dir = path.join(stateDir, 'att/.contrib/.db/forever/dungeons & raids'), names = new Map<number, string>();
  if (!fs.existsSync(dir)) return names;
  for (const f of fs.readdirSync(dir)) for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/(?:\bn\(|creatureID = |\bcrs? = \{?\s*|^\s*)(\d{5,})(?:, \{| \},|,)\s*--\s*([^\n<]+)/gm)) if (!names.has(+m[1]!)) names.set(+m[1]!, m[2]!.trim());
  return names;
}
