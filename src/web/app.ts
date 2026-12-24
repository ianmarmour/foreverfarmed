// Forever Farmed: what to farm in WoW Forever. Reads data/meta.json, data/loot/* (loot tables), data/icons.json and
// data/h/<region>-<house>.json (one auction house, refreshed hourly). Compiled to public/app.js by `npm run web`.
// Views live in the URL hash as plain names: #us-110, #us-110-items, #us-110-mob-1837, #us-110-item-2589.
import type {
  Category, DungeonFloors, DungeonMap, DungeonPools, DungeonRuns, DungeonsFile, DungeonSpot, DungeonTimes, FightsFile, HouseFile, Icons, ItemRow, Items, Kind, Maps, Meta, MobRow, MobSource, Names, NodesFile, PoolChunk, PoolEntry, RealsFile, RouteLines, RoutesIndex, RouteSummary, Source, SourceKind, Tips, Version,
} from '../shared/types.d.ts';
import type { Dot, MapPull } from './dungeon-map.js';
import { hourOf } from './picks.js';

/** A panel to go back to: a mob's, a route's or a dungeon's, scrolled where it was, with its own way back (up). */
interface Back { mob?: number; route?: string; dungeon?: string; scroll: number; up?: Back | null }

/* ---------- helpers ---------- */
function $<T extends HTMLElement = HTMLElement>(s: string): T {
  const el = document.querySelector<T>(s);
  if (!el) throw new Error(`missing ${s}`);
  return el;
}
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s).replace(/[&<>"']/g, (c) => ESC[c] ?? c);
const norm = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const fmtInt = (n: number): string => Math.round(n).toLocaleString('en-US');

type Q = 'poor' | 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'artifact';
const QUALITY: Record<string, Q> = { P: 'poor', C: 'common', U: 'uncommon', R: 'rare', E: 'epic', L: 'legendary', A: 'artifact', H: 'artifact' };
const LANGS = { en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français', pt: 'Português', ru: 'Русский', ko: '한국어', zh: '简体中文', tw: '繁體中文' } as const;
type Lang = keyof typeof LANGS;
const isLang = (v: unknown): v is Lang => typeof v === 'string' && v in LANGS;
const FACTIONS: [string, string][] = [['alliance', 'Alliance'], ['horde', 'Horde'], ['neutral', 'Blackwater']];
const RANKS: Record<number, [string, string]> = { 1: ['Elite', 'b-elite'], 2: ['Rare elite', 'b-rare'], 3: ['Boss', 'b-boss'], 4: ['Rare', 'b-rare'] };
const KINDS: Record<Kind, string> = { w: 'Open world', d: 'Dungeon', r: 'Raid', b: 'Battleground', t: 'Town', u: 'Unknown location' };

/** How each kind of source is named in an item's Drop Sources list. */
const SOURCES: Record<SourceKind, string> = { m: 'Mob drop', s: 'Skinning', h: 'Herbalism', o: 'Mining', f: 'Fishing' };

interface Col { key: string; label: string; cls?: string; nosort?: boolean; l?: boolean }
const MOB_COLS: Col[] = [
  { key: 'rk', label: '#', cls: 'col-rk', nosort: true },
  { key: 'name', label: 'Mob', l: true },
  { key: 'perHour', label: 'Gold / hour' },
  { key: 'ahShare', label: 'AH share', cls: 'col-ah' },
  { key: 'place', label: 'Location', l: true, cls: 'col-place' },
  { key: 'drops', label: 'Top drops', l: true, cls: 'col-drops', nosort: true },
  { key: 'pool', label: 'Loot table', cls: 'col-pool' },
  { key: 'spawns', label: 'Spawns', cls: 'col-spawns' },
  { key: 'respawn', label: 'Respawn', cls: 'col-spawns' },
];

/** A source of an item, resolved for display. */
interface Src {
  k: SourceKind;
  pct: number;
  per: number;
  nf: number;
  id: number;
  name: string;
  place: string;
  min: number;
  max: number;
  rank: number;
  mflags: number;
  skill: number;
}
type Srcs = null | 'v' | Src[];
interface Row {
  id: number;
  price: number | null;
  min: number | null;
  qty: number;
  chg: number | null;
  sold: number;
  gold: number;
  sp: (number | null)[];
  sq: number[];
  gone: number | null;
  q: Q;
  cat: string;
  flags: number;
  nsrc: number;
  supply: number | null;
  src: Srcs;
}
interface MobView {
  id: number;
  m: MobRow;
  name: string;
  min: number;
  max: number;
  rank: number;
  place: string;
  kind: Kind;
  spawns: number;
  respawn: number;
  live: number;
  /** Kills an hour the spawns allow, however fast you kill. */
  cap: number;
  /** Health (1.12, or a typical one for its rank and level) and the run to the next spawn, in yards. */
  hp: number;
  gap: number;
  /** Seconds a kill takes you: health / DPS + the run to the next spawn + looting + the other mobs that join in. */
  secs: number;
  /** Of those, seconds the other mobs that come into its pulls take (fights.json), and the copper their loot adds a kill. */
  fight: number;
  joinGold: number;
  joined: boolean;
  /** its spawn points, and how many of them pull more than the character can take (skipped), with that damage */
  points: number;
  unsafe: number;
  worst: number;
  /** Kills an hour at your speed, capped by the spawns. */
  kph: number;
  perHour: number;
  coin: number;
  kills: number;
  flags: number;
  notable: PoolEntry[];
  pool: number;
  per100: number;
  ah: number;
  ahShare: number;
  top: [number, number][];
  /** What skinning every corpse adds per 100 kills (counted in per100 while the Count skins filter is on). */
  skin100: number;
  /** Worth far more than usual right now: [times its usual value, the drop whose price spiked]. Low confidence. */
  spike: [number, number] | null;
  /** Most of its gold is drops that sell under 20 a day: [% of its gold, the main such drop]. Low confidence. */
  thin: [number, number] | null;
}

// Filters: inside a group any may match; across groups all must. 'only' filters each must hold.
/**
 * label: in the Add filter menu; chip: on the active-filter chip, when it should read differently there.
 * quiet: a default that shows no chip (it is always on unless the menu turns it off).
 */
const MOB_FILTERS: Record<string, { label: string; chip?: string; group: string; quiet?: boolean; test: (m: MobView) => boolean }> = {
  world: { label: 'Open world', group: 'place', test: (m) => m.kind === 'w' },
  dungeon: { label: 'Dungeons', group: 'place', test: (m) => m.kind === 'd' },
  raid: { label: 'Raids', group: 'place', test: (m) => m.kind === 'r' },
  bg: { label: 'Battlegrounds', group: 'place', test: (m) => m.kind === 'b' },
  town: { label: 'Towns & cities', group: 'place', test: (m) => m.kind === 't' },
  unknown: { label: 'Unknown location', group: 'place', test: (m) => m.kind === 'u' },
  normal: { label: 'Normal', group: 'type', test: (m) => !m.rank },
  elite: { label: 'Elite', group: 'type', test: (m) => m.rank === 1 },
  rare: { label: 'Rare', group: 'type', test: (m) => m.rank === 2 || m.rank === 4 },
  boss: { label: 'Boss', group: 'type', test: (m) => m.rank === 3 },
  lv55: { label: 'Level 55+', group: 'level', test: (m) => m.max >= 55 },
  lv45: { label: 'Level 45–54', group: 'level', test: (m) => m.max >= 45 && m.min < 55 },
  lv35: { label: 'Level 35–44', group: 'level', test: (m) => m.max >= 35 && m.min < 45 },
  lv25: { label: 'Level 25–34', group: 'level', test: (m) => m.max >= 25 && m.min < 35 },
  lv1: { label: 'Under level 25', group: 'level', test: (m) => m.min < 25 },
  // Faction and event NPCs are left out unless included (see mobView).
  withFaction: { label: 'Faction NPC', chip: 'Faction NPCs', group: 'with', test: () => true },
  withEvent: { label: 'Event NPC', chip: 'Event NPCs', group: 'with', test: () => true },
  // Not a filter: it adds each skinnable mob's skins to its gold, so every mob stays listed.
  skin: { label: 'Skinning', group: 'skin', test: () => true },
  // Confidence in a mob's gold: low when it rests on a price spike or slow-selling drops (the ⚠). There is no
  // medium yet, so every other mob counts as high.
  confHigh: { label: 'High', group: 'conf', quiet: true, test: (m) => !m.spike && !m.thin },
  confMed: { label: 'Medium', group: 'conf', quiet: true, test: () => false },
  confLow: { label: 'Low', chip: 'Low confidence', group: 'conf', test: (m) => !!(m.spike || m.thin) },
};
const MOB_MENU: [string, string[]][] = [
  ['Location', ['world', 'dungeon', 'raid', 'bg', 'town', 'unknown']],
  ['Mob Type', ['normal', 'elite', 'rare', 'boss']],
  ['Mob Level', ['lv55', 'lv45', 'lv35', 'lv25', 'lv1']],
  ['Include', ['withFaction', 'withEvent', 'skin']],
  ['Confidence', ['confHigh', 'confMed', 'confLow']],
];
const AH_CUT = 0.95; // the auction house keeps 5% of each sale
// Gold an hour = what a kill earns * kills an hour: your pace, unless the mob can't keep up. A mob allows
// up-at-once * 3600 / respawn kills an hour in the open world. Dungeons reset (5 instances an hour);
// raids are one clear per lockout (Zul'Gurub and Ruins of Ahn'Qiraj every 3 days, the rest weekly).
// Your pace on each mob: a kill takes its health / your DPS, then you run to the next one and loot.
const DEFAULT_DPS = 350; // about the median of the classes at level 60
const RUN_SPEED = 7; // yards a second on foot
const LOOT_SECS = 3; // looting and pulling the next one
const TRAVELS = [7, 9.8, 11.2, 14]; // walking, travel form, mount, epic mount (yards a second)
const DEFAULT_TRAVEL = 11.2;
/** Seconds to the next spawn point this many yards away: on foot, or mounting up first when that's quicker (3 s to
 *  summon a mount, 1.5 s into travel form; getting off for the fight is free). Close spawns are walked. */
function runSecs(yd: number): number {
  if (yd <= 0) return 0;
  const walk = yd / RUN_SPEED;
  return S.travel > RUN_SPEED ? Math.min(walk, (S.travel >= 11 ? 3 : 1.5) + yd / S.travel) : walk;
}
// A pull (fights.json): the mob, and the other mobs at its spawn point that come too (within their aggro radius). You
// kill them one at a time, the most dangerous first, and each hits you until it's dead: a pull that would do more
// damage than your character's health overwhelms you, so that spawn point is skipped. The rest are fought and looted
// (elites too). Killed ones are back after about 5 minutes, so circling back to a spawn point sooner meets only some.
const DEFAULT_HEALTH = 5000; // a geared level 60, after armor
const JOIN_RESPAWN = 300;
// The mob you came for may hit harder than that on its own: people solo elites by kiting and healing (Stone Guardian does 1.7
// times a character's health, the devilsaurs up to 1.5). Above this many times it's a group's fight.
const SOLO_LIMIT = 3;
/** Damage taken from a pull of [health, damage a second] mobs at your DPS: the order that takes least (Smith's rule). */
function pullDamage(list: [number, number][]): number {
  let t = 0, dmg = 0;
  for (const [hp, dps] of [...list].sort((a, b) => b[1] / Math.max(1, b[0]) - a[1] / Math.max(1, a[0]))) { t += hp / S.dps; dmg += dps * t; }
  return dmg;
}
// Layering: every layer has its own copy of the open world's spawns, and you can hop up to 10 times an hour.
// Each hop lands you among a fresh set of the mob (up at once), on top of what respawns where you are.
const LAYER_HOPS = [0, 1, 2, 3, 4, 5, 6, 8, 10];
const DEFAULT_LAYER_HOPS = 10;
const layered = (k: Kind): boolean => k === 'w' || k === 't';
const RESETS_PER_HOUR = 5;
const LOCKOUT_HOURS: Record<string, number> = { "Zul'Gurub": 72, "Ruins of Ahn'Qiraj": 72 };
const RAID_LOCKOUT = 168;
const ASSUMED_RESPAWN = 300; // a mob 1.12 doesn't know: the usual open-world timer
const ASSUMED_RARE_RESPAWN = 45000; // a rare or boss 1.12 doesn't know: the median of the open-world rares it does (12.5 h)
/** The respawn a mob is counted with when 1.12 has no timer for it. */
const assumedRespawn = (rank: number): number => (rank >= 2 ? ASSUMED_RARE_RESPAWN : ASSUMED_RESPAWN);
const PAGE = 100;
const DEFAULT_MOB_FILTERS = ['world', 'normal', 'confHigh', 'confMed']; // solo farming: elites take far longer per kill
const STORE = 'loot-ledger';

type Sort = [string, number];
const S = {
  meta: null as Meta | null,
  version: null as Version | null,
  items: {} as Items,
  cats: {} as Record<string, Category>,
  mobs: [] as MobRow[],
  /** npc -> the other mobs that join a fight at its spawns (data/fights.json) */
  fights: { mobs: {}, pulls: {} } as FightsFile,
  mobById: new Map<number, MobRow>(),
  house: null as Meta['houses'][number] | null,
  data: null as HouseFile | null,
  byId: new Map<number, Row>(),
  names: { i: {}, n: {} } as Names,
  icons: { size: 48, cols: 32, sheets: [], at: {} } as Icons,
  q: '',
  lang: 'en' as Lang,
  limit: PAGE,
  item: 0,
  menu: false,
  mobRows: [] as MobView[],
  mfilters: new Set(DEFAULT_MOB_FILTERS),
  msort: null as Sort | null,
  mob: 0,
  dps: DEFAULT_DPS,
  /** how much damage the character can take in one pull */
  health: DEFAULT_HEALTH,
  /** Grinding's travel speed between spawn points, yards a second (7: on foot) */
  travel: DEFAULT_TRAVEL,
  /** Dungeons: the group's damage per second together */
  gdps: 1200,
  /** Stand-ins for a mob 1.12 has no health or spawn spacing for: median health by rank and level, median spacing. */
  typical: { hp: new Map<string, number>(), gap: 30 },
  /** Layer hops an hour (0 = layering off). */
  hops: DEFAULT_LAYER_HOPS,
  builtSkin: false,
  /** Only drops at least this likely (% per kill, cast or node) count; 0 counts every drop. */
  cut: 0,
  /** Every mob's loot and skinning, once a cutoff needs them all (null until loaded). */
  allPools: null as PoolChunk | null,
  /** Mob values at the cutoff, worked out from allPools: key says for which cutoff, skinning and house. */
  cutVals: { key: '', vals: new Map<number, [number, number, [number, number][], number]>() },
  pools: new Map<number, Promise<PoolChunk>>(),
  /** Item tooltips by file, as they're opened. */
  tips: new Map<string, Promise<Tips>>(),
  maps: null as Promise<Maps> | null,
  /** The zone shown on the open mob's spawn map. */
  mapZone: '',
  /** The mob panel an item was opened from, and how far down it was scrolled, for the item panel's Back button. */
  /** Where the open item panel came from (a mob's loot table or a herb loop's herbs), for its back button. */
  /** Set once the first house has loaded: from then on, a new page in the URL is a new history entry. */
  booted: false,
  /** The panel to go back to (a mob, a route or a dungeon), and where it was scrolled; up: that panel's own way back. */
  back: null as Back | null,
  loot: { by: 'value' as 'value' | 'chance', q: '' },
};
const meta = (): Meta => S.meta!;
const version = (): Version => S.version!;
const data = (): HouseFile => S.data!;
const house = (): Meta['houses'][number] => S.house!;

/* ---------- formatting ---------- */
function money(c: number | null | undefined, compact = false): string {
  if (c === null || c === undefined) return '<span class="flat">—</span>';
  c = Math.round(c);
  const g = Math.floor(c / 10000), s = Math.floor((c % 10000) / 100), cp = c % 100;
  if ((compact && g >= 1) || g >= 1000) return `<span class="m">${fmtInt(g)}<i class="cg"></i></span>`;
  const parts: string[] = [];
  if (g) parts.push(`${g}<i class="cg"></i>`);
  if (s || (g && g < 100)) parts.push(`${g ? String(s).padStart(2, '0') : s}<i class="cs"></i>`);
  if (!g && (cp || !s)) parts.push(`${s ? String(cp).padStart(2, '0') : cp}<i class="cc"></i>`);
  return `<span class="m">${parts.join('')}</span>`;
}
function moneyText(c: number | null | undefined): string {
  if (c === null || c === undefined) return '—';
  const g = Math.floor(c / 10000), s = Math.floor((c % 10000) / 100), cp = Math.round(c % 100);
  return g ? `${fmtInt(g)}g ${s}s` : s ? `${s}s ${cp}c` : `${cp}c`;
}
function durText(secs: number): string {
  if (secs < 90) return `${Math.round(secs)} s`;
  if (secs < 90 * 60) return `${Math.round(secs / 60)} min`;
  if (secs < 48 * 3600) return `${+(secs / 3600).toFixed(secs < 10 * 3600 ? 1 : 0)} h`;
  return `${Math.round(secs / 86400)} days`;
}
const kphText = (v: number): string => (v >= 10 ? fmtInt(v) : v >= 1 ? v.toFixed(1) : v > 0 ? String(+v.toPrecision(1)) : '0');
function chg(v: number | null): string {
  if (v === null) return '<span class="new">new</span>';
  if (v === 0) return '<span class="flat">0.0%</span>';
  return `<span class="${v > 0 ? 'up' : 'down'}">${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%</span>`;
}
function supply(r: Row): string {
  if (r.qty === 0 && r.sold > 0) return '<span class="out">sold out</span>';
  if (r.supply === null) return '<span class="flat">∞</span>';
  if (r.supply < 1) return `<span class="tight">${Math.max(1, Math.round(r.supply * 24))}h</span>`;
  return r.supply < 10 ? `${r.supply.toFixed(1)}d` : `${Math.round(r.supply)}d`;
}
const pct = (v: number | null | undefined): string =>
  v === null || v === undefined ? '—' : v >= 10 ? `${Math.round(v)}%` : v >= 1 ? `${v.toFixed(1)}%` : v >= 0.1 ? `${v.toFixed(2)}%` : v > 0 ? `${+v.toPrecision(2)}%` : '?';
const utc = (ts: number): string => new Date(ts * 1000).toISOString().slice(11, 16);
/** Day and time, e.g. "Dec 18 11:32": the chart's axis spans days, so the time alone repeats. */
const dayUtc = (ts: number): string => `${new Date(ts * 1000).toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} ${utc(ts)}`;
function ago(ts: number): string {
  const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
  return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.floor(m / 60)} h ${m % 60} min ago` : `${Math.floor(m / 1440)} days ago`;
}
/** An item's icon from the sprite sheets (the page can't load images from other sites). */
function icon(id: number, size = 28): string {
  const key = S.items[id]?.[3];
  const at = key ? S.icons.at[key] : undefined;
  const sheet = at ? S.icons.sheets[at[0]] : undefined;
  if (!at || !sheet) return `<span class="ic" style="width:${size}px;height:${size}px"></span>`;
  const { cols } = S.icons;
  const x = (at[1] % cols) * size, y = Math.floor(at[1] / cols) * size;
  return `<span class="ic" style="width:${size}px;height:${size}px;background:url(data/icons/${sheet}) -${x}px -${y}px/${cols * size}px auto no-repeat"></span>`;
}
const qualityOf = (it: ItemRow | undefined): Q => (it ? (QUALITY[it[1]] ?? 'common') : 'common');
const itemName = (id: number): string => (S.lang !== 'en' && S.names.i[id]) || S.items[id]?.[0] || `Item #${id}`;
const mobName = (m: MobRow): string => (S.lang !== 'en' && S.names.n[m[0]]) || m[1];
const lvlText = (min: number, max: number, flags = 0): string => (flags & 32 ? '??' : !max ? '?' : `${flags & 64 ? '~' : ''}${min === max ? min : `${min}–${max}`}`);
const rankBadge = (rank: number): string => {
  const r = RANKS[rank];
  return r ? `<span class="badge ${r[1]}">${r[0]}</span>` : '';
};
const factionName = (f: string): string => FACTIONS.find((x) => x[0] === f)?.[1] ?? f;
const houseLabel = (): string => `${house().region.toUpperCase()} ${esc(house().ruleset)} ${esc(factionName(house().faction))}`;

/* ---------- data ---------- */
async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return (await res.json()) as T;
}

const isMobSource = (s: Source): s is MobSource => s[0] === 'm' || s[0] === 's';
/** Every source of an item, best first. Mobs resolve to their mobs.json entry. */
function sourcesOf(id: number): Srcs {
  const src = S.items[id]?.[5];
  if (!Array.isArray(src)) return src ?? null;
  return src.map((s: Source): Src => {
    if (isMobSource(s)) {
      const m = S.mobById.get(s[4]);
      return { k: s[0], pct: s[1], per: s[2], nf: s[3], id: s[4], name: m ? mobName(m) : `NPC #${s[4]}`, place: m?.[5] ?? '', min: m?.[2] ?? 0, max: m?.[3] ?? 0, rank: m?.[4] ?? 0, mflags: m?.[10] ?? 0, skill: 0 };
    }
    return { k: s[0], pct: s[1], per: s[2], nf: 0, id: 0, name: s[4] || (s[0] === 'f' ? 'Open water' : ''), place: s[5], min: 0, max: 0, rank: 0, mflags: 0, skill: s[6] };
  });
}

/** An item's market data on this house (or none: not listed here) and where it comes from. */
function makeRow(id: number, m?: HouseFile['rows'][number]): Row {
  const it = S.items[id];
  const src = sourcesOf(id);
  const r: Row = {
    id, price: m?.[1] ?? null, min: m?.[2] ?? null, qty: m?.[3] ?? 0, chg: m?.[4] ?? null, sold: m?.[5] ?? 0, gold: m?.[6] ?? 0,
    sp: m?.[7] ?? [], sq: m?.[8] ?? [], gone: m?.[9] ?? null, q: qualityOf(it), cat: it?.[2] ?? 'other', flags: it?.[6] ?? 0,
    nsrc: it?.[7] ?? 0, supply: m && m[5] > 0 ? m[3] / m[5] : null, src,
  };
  return r;
}

function buildRows(): void {
  S.byId = new Map(data().rows.map((r) => [r[0], makeRow(r[0], r)]));
}

/** An item's row on this house, or a stand-in when nobody lists it here. */
const itemRef = (id: number): Row => S.byId.get(id) ?? makeRow(id);

/** What n units of an item earn here: what units really sold for minus the AH cut, for as many as sell in a day; vendor price for the rest. */
function earn(id: number, n: number): { total: number; ah: number } {
  const r = S.byId.get(id);
  const sell = S.items[id]?.[4] ?? 0;
  // Vendors sell it without limit: nobody pays more on the AH. Otherwise count what units really sold for
  // (gold traded / units sold), never above today's market price: one silly listing can't inflate it.
  if (!r?.price || r.sold < 5 || S.items[id]?.[5] === 'v' || S.items[id]?.[1] === 'P') return { total: n * sell, ah: 0 };
  // Whichever pays more: a vendor beats the AH when the price after its cut is lower.
  const unit = Math.min(r.price, r.gold / r.sold) * AH_CUT;
  if (unit <= sell) return { total: n * sell, ah: 0 };
  const onAh = Math.min(n, r.sold);
  const ah = onAh * unit;
  return { total: ah + (n - onAh) * sell, ah };
}

function buildMobRows(): void {
  // Gold per 100 kills over each mob's FULL loot table is worked out with the hourly data (data/h/*.json); if that
  // file predates the loot tables, fall back to each mob's notable drops.
  const vals = data().loot === version().hash ? new Map(data().mobs.map((v) => [v[0], v])) : new Map<number, HouseFile['mobs'][number]>();
  const skinOn = (S.builtSkin = S.mfilters.has('skin'));
  const cut = S.cut > 0 && S.allPools ? cutValues(skinOn) : null;
  S.mobRows = S.mobs.map((m): MobView => {
    const [id, name, min, max, rank, place, kind, spawns, coin, kills, flags, notable, pool, respawn = 0, live0 = spawns, hp0 = 0, gap0 = 0] = m;
    // A rare or boss is up once at a time, whichever of its spawn points it picks (older data counted every point).
    const live = rank >= 2 ? Math.min(live0, 1) : live0;
    let per100: number, ah: number, top: [number, number][], skin100 = 0;
    const v = vals.get(id);
    const c = cut?.get(id);
    if (cut) [per100, ah, top, skin100] = c ?? [coin * 100, 0, [], 0];
    else if (v) {
      [, per100, ah, top] = v;
      if (v.length === 7) {
        skin100 = v[4];
        if (skinOn) {
          per100 += v[4];
          ah += v[5];
          top = v[6];
        }
      }
    } else {
      per100 = coin * 100;
      ah = 0;
      const t: [number, number, number][] = [];
      for (const [item, chance, perKill, f] of notable) {
        if (f & 1 || chance < S.cut) continue;
        const e = earn(item, perKill * 100);
        per100 += e.total;
        ah += e.ah;
        if (e.ah > 0) t.push([e.ah, item, chance]);
      }
      top = t.sort((a, b) => b[0] - a[0]).slice(0, 3).map((x): [number, number] => [x[1], x[2]]);
    }
    // No known level (some of Forever's new mobs): no health to work out a kill from, so no pace and no gold per hour.
    const cap = max > 0 ? capOf(kind, place, live, respawn || assumedRespawn(rank)) : 0;
    const hp = hp0 || typicalHp(rank, max);
    // With only some spawn points up at once (a pool), the nearest live one is further away: spacing grows with sqrt.
    const gap = spawns > 1 ? (gap0 || S.typical.gap) * Math.sqrt(Math.max(1, spawns / Math.max(live, 1))) : 0;
    const secs = hp / S.dps + runSecs(gap) + LOOT_SECS;
    const kph = Math.min(3600 / secs, cap);
    return { id, m, name, min, max, rank, place, kind, spawns, respawn, live, cap, hp, gap, secs, fight: 0, joinGold: 0, joined: false, points: 0, unsafe: 0, worst: 0, kph, perHour: (per100 / 100) * kph, coin, kills, flags, notable, pool, per100, ah, ahShare: per100 ? ah / per100 : 0, top, skin100,
      spike: (data().loot === version().hash && data().spikes?.[id]) || null,
      thin: (data().loot === version().hash && data().thin?.[id]) || null };
  });
  // Its pulls: a spawn point whose pull would overwhelm the character is skipped (fewer spawns to farm, further apart);
  // at the others, the mobs that come too are fought and looted. Their time always comes off this mob's kills; their
  // loot is counted but never lifts the gold above what this mob would earn with nothing else there (another mob's loot
  // doesn't make this one a better farm).
  const per100Of = new Map(S.mobRows.map((r) => [r.id, r.per100]));
  const mobs = S.fights.mobs ?? {}, pulls = S.fights.pulls ?? {};
  for (const r of S.mobRows) {
    // Open world only: dungeons and raids are fought in a group, not alone.
    if (!r.cap || r.kind !== 'w') continue;
    const self: [number, number] = [r.hp, r.m[17] ?? 0];
    const [points = 0, groups = []] = pulls[r.id] ?? [];
    const classes: [number, [number, number][]][] = [...groups, [Math.max(0, points - groups.reduce((s, [n]) => s + n, 0)) || (points ? 0 : 1), []]];
    const own = pullDamage([self]), most = own <= SOLO_LIMIT * S.health ? Math.max(own, S.health) : S.health;
    let safe = 0, worst = 0, otherSecs = 0, otherGold = 0;
    for (const [n, list] of classes) {
      if (!n) continue;
      const others = list.flatMap(([npc, k]): [number, number, number][] => { const s = mobs[npc]; return s ? Array<[number, number, number]>(k).fill([s[0], s[1], npc]) : []; });
      const dmg = pullDamage([self, ...others.map(([hp, dps]): [number, number] => [hp, dps])]);
      if (dmg > most) { worst = Math.max(worst, dmg); continue; }
      safe += n;
      otherSecs += n * others.reduce((v, [hp]) => v + hp / S.dps + LOOT_SECS, 0);
      otherGold += n * others.reduce((v, [, , npc]) => v + (per100Of.get(npc) ?? 0) / 100, 0);
    }
    const all = points || 1;
    r.points = points; r.unsafe = all - safe; r.worst = worst;
    if (!safe) { r.kph = 0; r.perHour = 0; r.cap = 0; continue; }
    const share = safe / all;
    // Fewer spawns to farm: the cap shrinks, and the next safe one is further away.
    if (share < 1) { r.cap *= share; r.secs = r.hp / S.dps + runSecs(r.gap / Math.sqrt(share)) + LOOT_SECS; r.kph = Math.min(3600 / r.secs, r.cap); }
    const back = r.spawns > 0 && r.kph > 0 ? Math.min(1, (r.spawns * share * 3600) / r.kph / JOIN_RESPAWN) : 1;
    const secs = (back * otherSecs) / safe, gold = (back * otherGold) / safe;
    const kph1 = Math.min(3600 / r.secs, r.cap), kph2 = Math.min(3600 / (r.secs + secs), r.cap);
    r.joined = secs > 0;
    r.fight = secs;
    r.joinGold = gold;
    r.secs += secs;
    r.kph = kph2;
    r.perHour = Math.min((r.per100 / 100 + gold) * kph2, (r.per100 / 100) * kph1);
  }
  if (dungeonOn()) void renderDungeons();
}

/** Kills an hour a mob's spawns allow (0: nowhere to find it). */
/**
 * Every mob's gold per 100 kills counting only drops at least S.cut % likely, from the full loot tables at this
 * house's prices: the same sum the hourly job does for every drop (coin always counts). Kept until the cutoff,
 * skinning or prices change.
 */
function cutValues(skinOn: boolean): Map<number, [number, number, [number, number][], number]> {
  const key = `${S.cut}|${skinOn}|${S.house?.key}|${data().ts}`;
  if (S.cutVals.key === key) return S.cutVals.vals;
  const worth = (lists: PoolEntry[][]): [number, number, [number, number][]] => {
    const units = new Map<number, [number, number]>();
    for (const list of lists) for (const [item, chance, perKill, f] of list) {
      if (f & 1 || !perKill || chance < S.cut) continue; // quest-only drops don't sell
      const [n, c] = units.get(item) ?? [0, 0];
      units.set(item, [n + perKill * 100, Math.max(c, chance)]);
    }
    let v = 0, ah = 0;
    const top: [number, number, number][] = [];
    for (const [item, [n, chance]] of units) {
      const e = earn(item, n);
      v += e.total;
      ah += e.ah;
      if (e.ah > 0) top.push([e.ah, item, chance]);
    }
    return [v, ah, top.sort((a, b) => b[0] - a[0]).slice(0, 3).map((t): [number, number] => [t[1], t[2]])];
  };
  const vals = new Map<number, [number, number, [number, number][], number]>();
  for (const m of S.mobs) {
    const p = S.allPools?.[m[0]];
    const [v, ah, top] = worth([p?.l ?? []]);
    let out: [number, number, [number, number][], number] = [m[8] * 100 + v, ah, top, 0];
    if (p?.s.length) {
      const [vs, ahs, tops] = worth([p.l, p.s]);
      out = skinOn ? [m[8] * 100 + vs, ahs, tops, vs - v] : [out[0], ah, top, vs - v];
    }
    vals.set(m[0], out);
  }
  S.cutVals = { key, vals };
  return vals;
}

/** Load every loot table (the cutoff needs them all), then rebuild the mob list. */
async function loadAllPools(): Promise<void> {
  if (S.allPools) return;
  const n = version().pools;
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => pool(i).then(() => S.pools.get(i)!)));
  S.allPools = Object.assign({}, ...parts) as PoolChunk;
}

/** Median health of mobs of a rank at a level, for mobs 1.12 has no health for. */
function typicalHp(rank: number, level: number): number {
  return S.typical.hp.get(`${rank}|${level}`) ?? S.typical.hp.get(`0|${level}`) ?? 42 * Math.max(1, level) + 40;
}
function learnTypical(): void {
  const by = new Map<string, number[]>();
  const gaps: number[] = [];
  for (const m of S.mobs) {
    const [hp = 0, gap = 0] = [m[15], m[16]];
    if (hp > 0) by.set(`${m[4]}|${m[3]}`, [...(by.get(`${m[4]}|${m[3]}`) ?? []), hp]);
    if (gap > 0) gaps.push(gap);
  }
  const median = (a: number[]): number => a.sort((x, y) => x - y)[a.length >> 1] ?? 0;
  S.typical = { hp: new Map([...by].map(([k, v]) => [k, median(v)])), gap: median(gaps) || 30 };
}

function capOf(kind: Kind, place: string, live: number, respawn: number): number {
  if (!live) return 0;
  if (kind === 'd') return live * RESETS_PER_HOUR;
  if (kind === 'r') return live / (LOCKOUT_HOURS[place] ?? RAID_LOCKOUT);
  const own = (live * 3600) / respawn;
  // Each layer swap finds that layer's set again, but only as much of it as has respawned in the hour since: a rare
  // that takes 12 hours to come back gives a swap 1/12 of a kill, not a whole one.
  return layered(kind) ? own + Math.min(live, own) * S.hops : own;
}
function respawnText(m: MobView): string {
  if (m.kind === 'd') return 'resets';
  if (m.kind === 'r') return `${durText((LOCKOUT_HOURS[m.place] ?? RAID_LOCKOUT) * 3600)} lockout`;
  return m.respawn ? durText(m.respawn) : '';
}

async function loadHouse(key: string): Promise<void> {
  S.house = meta().houses.find((h) => h.key === key) ?? meta().houses[0] ?? null;
  S.data = await get<HouseFile>(`data/h/${house().key}.json`);
  buildRows();
  buildMobRows();
  S.limit = PAGE;
  save();
  renderAll();
  if (S.cut > 0 && !S.allPools) void loadAllPools().then(() => { buildMobRows(); renderAll(); }, () => undefined);
  if (!$('#herbs').hidden) void renderHerbs(); // a new house's prices: rank the herb loops again
}

async function loadLang(lang: Lang): Promise<void> {
  S.names = { i: {}, n: {} };
  if (lang !== 'en') S.names = await get<Names>(`data/loot/names/${lang}.json`).catch(() => ({ i: {}, n: {} }));
}

async function pool(id: number): Promise<PoolChunk[string]> {
  const chunk = id % version().pools;
  let p = S.pools.get(chunk);
  if (!p) S.pools.set(chunk, (p = get<PoolChunk>(`data/loot/pool/${chunk}.json`)));
  return (await p)[id] ?? { l: [], s: [] };
}

/* ---------- filtering ---------- */
function mobValue(m: MobView, key: string): number {
  switch (key) {
    case 'perHour': return m.perHour;
    case 'ahShare': return m.ahShare;
    case 'pool': return m.pool;
    case 'spawns': return m.spawns;
    case 'respawn': return m.kind === 'd' || m.kind === 'r' ? 1e9 : m.respawn || 1e8; // unknown and instances last when shortest first
    default: return m.per100;
  }
}
const MOB_SORT: Sort = ['perHour', -1];
function mobView(): MobView[] {
  if (S.builtSkin !== S.mfilters.has('skin')) buildMobRows();
  // Faction NPCs (only the other faction can attack them) and event-only mobs, unless included.
  const faction = S.mfilters.has('withFaction'), event = S.mfilters.has('withEvent');
  let rows = S.mobRows.filter((m) => (faction || !(m.flags & 1)) && (event || !(m.flags & 2)));
  if (S.q) {
    const q = norm(S.q);
    rows = rows.filter((m) => norm(mobName(m.m)).includes(q) || norm(m.name).includes(q) || norm(m.place).includes(q) ||
      m.notable.some((d) => norm(itemName(d[0])).includes(q) || norm(S.items[d[0]]?.[0] ?? '').includes(q)));
  }
  const groups = new Map<string, string[]>();
  for (const id of S.mfilters) {
    const g = MOB_FILTERS[id]?.group;
    if (g) groups.set(g, [...(groups.get(g) ?? []), id]);
  }
  for (const [g, ids] of groups) {
    const tests = ids.map((id) => MOB_FILTERS[id]!.test);
    rows = g === 'only' ? rows.filter((m) => tests.every((t) => t(m))) : rows.filter((m) => tests.some((t) => t(m)));
  }
  const [key, dir] = S.msort ?? MOB_SORT;
  return [...rows].sort((a, b) => (key === 'name' ? dir * mobName(a.m).localeCompare(mobName(b.m)) : key === 'place' ? dir * a.place.localeCompare(b.place) : dir * (mobValue(a, key) - mobValue(b, key))) || b.perHour - a.perHour || b.per100 - a.per100);
}

/* ---------- render ---------- */
/** Where the last header controls are kept, so the next visit can draw them before any data arrives (see index.html). */
const CONTROLS_STORE = `${STORE}:controls`;
function renderControls(): void {
  const h = house();
  const houses = meta().houses;
  const regions = [...new Set(houses.map((x) => x.region))];
  const rulesets = [...new Set(houses.filter((x) => x.region === h.region).map((x) => x.ruleset))];
  const seg = (items: [string, string][], cur: string, kind: string): string =>
    `<div class="seg" role="group" aria-label="${kind}">${items.map(([v, label]) => `<button class="${esc(v)}" data-${kind}="${esc(v)}" aria-pressed="${v === cur}">${esc(label)}</button>`).join('')}</div>`;
  $('#controls').innerHTML =
    seg(regions.map((r): [string, string] => [r, r.toUpperCase()]), h.region, 'region') +
    `<select class="pick" id="ruleset" aria-label="Ruleset">${rulesets.map((r) => `<option value="${esc(r)}" ${r === h.ruleset ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>` +
    seg(FACTIONS.filter(([f]) => houses.some((x) => x.region === h.region && x.faction === f)), h.faction, 'faction') +
    `<select class="pick" id="lang" aria-label="Language">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === S.lang ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
  try { localStorage.setItem(CONTROLS_STORE, $('#controls').innerHTML); } catch { /* storage unavailable: the page's default controls show first */ }
}

function switchHouse(change: Partial<Pick<Meta['houses'][number], 'region' | 'ruleset' | 'faction'>>): void {
  const want = { region: house().region, ruleset: house().ruleset, faction: house().faction, ...change };
  const hs = meta().houses;
  const pick =
    hs.find((x) => x.region === want.region && x.ruleset === want.ruleset && x.faction === want.faction) ??
    hs.find((x) => x.region === want.region && x.faction === want.faction && x.ruleset === 'PvP') ??
    hs.find((x) => x.region === want.region && x.faction === want.faction) ??
    hs.find((x) => x.region === want.region);
  if (pick && pick.key !== house().key) void loadHouse(pick.key);
}

function renderStatus(): void {
  const d = data();
  // When the newest player-recorded loot data was published (Forever Drop Tables), else when the tables were built.
  const rec = version().forever.recordedUntil;
  const dropTs = (typeof rec === 'number' ? rec : Math.floor(Date.parse(rec) / 1000)) || version().builtAt;
  const stale = Date.now() / 1000 - d.ts > 2 * 3600;
  $('#status').innerHTML =
    `<span class="pulse${stale ? ' stale' : ''}"></span>` +
    `<span>Auction Data: <b>${utc(d.ts)} UTC</b> <span class="ago">(${ago(d.ts)})</span></span>` +
    `<span title="Loot tables for ${esc(version().build)}">Drop Data: <b>${utc(dropTs)} UTC</b> <span class="ago">(${ago(dropTs)})</span></span>`;
}

function chips(active: string[], attr: string, label: (id: string) => string, cls: (id: string) => string = () => ''): string {
  return active.map((id) => `<button class="chip${cls(id)}" data-${attr}="${esc(id)}" title="Remove this filter">${esc(label(id))}<span aria-hidden="true">✕</span></button>`).join('') +
    `<button class="add" id="add" aria-expanded="${S.menu}" aria-controls="menu">+ Add filter</button>` +
    (active.length > 1 ? `<button class="clear" id="clear">Clear all</button>` : '');
}

function renderFilters(): void {
  const menu = $('#menu');
  menu.hidden = !S.menu;
  $('#chips').innerHTML = chips([...S.mfilters].filter((id) => !MOB_FILTERS[id]?.quiet), 'unmfilter', (id) => MOB_FILTERS[id]?.chip ?? MOB_FILTERS[id]?.label ?? id);
  const opt = (id: string): string => `<button class="opt" data-mfilter="${id}" aria-pressed="${S.mfilters.has(id)}">${esc(MOB_FILTERS[id]?.label ?? id)}</button>`;
  menu.innerHTML = MOB_MENU.map(([h, ids]) => `<div class="mg"><div class="mh">${h}</div>${ids.map(opt).join('')}</div>`).join('');
}
function mobLine(m: MobView): string {
  return `Level ${lvlText(m.min, m.max, m.flags)}${rankBadge(m.rank)}${m.flags & 1 ? '<span class="badge b-faction">Faction NPC</span>' : ''}${m.flags & 2 ? '<span class="badge b-dim">Event</span>' : ''}`;
}

function head(cols: Col[], skey: string, sdir: number, attr = 'sort'): string {
  return `<tr>${cols.map((c) => `<th class="${c.l ? 'l ' : ''}${c.cls ?? ''}${c.nosort ? ' nosort' : ''}" ${c.nosort ? '' : `data-${attr}="${c.key}"`} ${skey === c.key ? `aria-sort="${sdir > 0 ? 'ascending' : 'descending'}"` : ''}>${c.label}</th>`).join('')}</tr>`;
}

function renderMore(total: number): void {
  const more = $('#more');
  more.hidden = total <= S.limit;
  more.textContent = `Show more (${fmtInt(total - S.limit)} left)`;
}

function renderTable(): void {
  const rows = mobView();
  const [skey, sdir] = S.msort ?? MOB_SORT;
  $('#grid thead').innerHTML = head(MOB_COLS, skey, sdir);
  const shown = rows.slice(0, S.limit);
  $('#grid tbody').innerHTML = shown.length
    ? shown.map((m, i) => {
      return `<tr data-mob="${m.id}">
        <td class="rk col-rk">${i + 1}</td>
        <td class="item mob"><b title="${esc(mobName(m.m))}">${esc(mobName(m.m))}</b><small>${mobLine(m)}</small></td>
        <td class="gold big" title="${m.cap ? esc(paceTip(m)) : ''}">${m.cap ? money(m.perHour, true) : '<span class="flat">—</span>'}${m.spike || m.thin ? `<span class="warn" title="${esc(warnTip(m))}">⚠</span>` : ''}</td>
        <td class="col-ah">${m.per100 ? `${Math.round(m.ahShare * 100)}%` : '—'}</td>
        <td class="col-place l">${esc(m.place)}</td>
        <td class="col-drops l">${m.top.length ? `<div class="chips-ic">${m.top.map(([id, p]) => `<span class="ic-q q-${itemRef(id).q}" title="${esc(itemName(id))}: ${pct(p)} drop">${icon(id, 28)}</span>`).join('')}</div>` : '<span class="flat">—</span>'}</td>
        <td class="col-pool pool">${fmtInt(m.pool)}<small>items</small></td>
        <td class="col-spawns">${m.spawns ? fmtInt(m.spawns) : '<span class="flat">—</span>'}</td>
        <td class="col-spawns">${respawnText(m) || `<span class="flat" title="Not in the 1.12 spawn tables: counted as ${durText(assumedRespawn(m.rank))}">?</span>`}</td>
      </tr>`;
    }).join('')
    : `<tr><td class="empty" colspan="${MOB_COLS.length}">No mob matches. Try another search or remove a filter.</td></tr>`;
  renderMore(rows.length);
  $('#hint').innerHTML = S.cut > 0 && !S.allPools ? 'Loading every loot table…' : '';
}

function renderAll(): void {
  renderControls();
  renderStatus();
  renderFilters();
  renderTable();
  if (S.item) openItem(S.item, false);
  else if (S.mob) void openMob(S.mob, false);
  sync();
}

/* ---------- item drawer ---------- */
function chart(r: Row): string {
  const ts = data().spark;
  const n = ts.length;
  const W = 600, H = 250, L = 64, R = 10, T = 12, B = 26;
  const pw = W - L - R, ph = H - T - B;
  const xs = (i: number): number => L + (n > 1 ? (i / (n - 1)) * pw : pw / 2);
  const prices = r.sp.filter((v): v is number => v !== null);
  if (!prices.length) return '<p class="d-note">No price history yet.</p>';
  let lo = Math.min(...prices), hi = Math.max(...prices);
  if (lo === hi) { lo *= 0.95; hi *= 1.05; }
  const pad = (hi - lo) * 0.12;
  lo = Math.max(0, lo - pad);
  hi += pad;
  const base = T + ph * 0.72;
  const y = (v: number): number => base - ((v - lo) / (hi - lo)) * (ph * 0.72);
  const qmax = Math.max(1, ...r.sq);
  const bw = Math.max(2, Math.min(12, (pw / Math.max(n, 1)) * 0.6));
  const bars = r.sq.map((q, i) => {
    const bh = (q / qmax) * ph * 0.22;
    return bh ? `<rect x="${(xs(i) - bw / 2).toFixed(1)}" y="${(T + ph - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="var(--line2)"/>` : '';
  }).join('');
  const pts = r.sp.flatMap((v, i): [number, number][] => (v === null ? [] : [[i, v]]));
  const line = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${xs(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const first = pts[0], last = pts.at(-1);
  const area = first && last && pts.length > 1 ? `${line}L${xs(last[0]).toFixed(1)} ${base}L${xs(first[0]).toFixed(1)} ${base}Z` : '';
  const dots = pts.length < 6 ? pts.map(([i, v]) => `<circle cx="${xs(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="var(--gold)"/>`).join('') : '';
  const gridY = [hi - pad, (hi + lo) / 2, lo + pad]
    .map((v) => `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${L - 8}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${moneyText(v)}</text>`).join('');
  const hot = ts.map((t, i) => {
    const x0 = i === 0 ? L : (xs(i - 1) + xs(i)) / 2, x1 = i === n - 1 ? W - R : (xs(i) + xs(i + 1)) / 2;
    return `<rect class="hot" x="${x0.toFixed(1)}" y="${T}" width="${(x1 - x0).toFixed(1)}" height="${ph}"><title>${dayUtc(t)} UTC · ${moneyText(r.sp[i])} · ${fmtInt(r.sq[i] ?? 0)} listed</title></rect>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Price and listings history">
    <defs><linearGradient id="ga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--gold)" stop-opacity=".28"/><stop offset="1" stop-color="var(--gold)" stop-opacity="0"/></linearGradient></defs>
    ${gridY}${bars}${area ? `<path d="${area}" fill="url(#ga)"/>` : ''}<path d="${line}" fill="none" stroke="var(--gold)" stroke-width="1.8" stroke-linejoin="round"/>${dots}
    <text x="${L}" y="${H - 6}">${ts[0] !== undefined ? dayUtc(ts[0]) : ''} UTC</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${ts.at(-1) !== undefined ? dayUtc(ts.at(-1)!) : ''} UTC</text>${hot}
  </svg>
  <div class="legend"><span><i style="background:var(--gold)"></i>Auction price</span><span><i style="background:var(--line2);height:8px"></i>Units listed</span></div>`;
}

function sourcesBlock(r: Row): string {
  if (r.src === null) return '<p class="d-note">New in WoW Forever, and nobody has recorded where it drops yet.</p>';
  if (r.src === 'v') return '<p class="d-note">Vendors sell it with unlimited stock, so farming it makes no sense.</p>';
  if (!r.src.length) return '<p class="d-note">No mob, node or fishing spot gives it. It\'s crafted, disenchanted, or comes from a quest or container.</p>';
  // Laid out like the board's Mob column: the name, then level (or skill) with its badges underneath.
  const rows = r.src.map((s) => {
    const isMob = s.k === 'm' || s.k === 's';
    const sub = isMob ? `Level ${lvlText(s.min, s.max, s.mflags)}` : s.skill ? `Skill ${s.skill}` : '';
    const kind = s.k === 'm' ? '' : `<span class="badge b-dim">${esc(SOURCES[s.k])}</span>`;
    return `<div class="lr src${s.nf ? ' dim' : ''}"${isMob ? ` data-mob="${s.id}"` : ''}>
      <span class="sn"><b>${esc(s.name)}</b><small>${sub}${isMob ? rankBadge(s.rank) : ''}${kind}</small></span>
      <span class="sl">${esc(s.place) || '<span class="flat">—</span>'}</span><span>${pct(s.pct)}</span></div>`;
  }).join('');
  return `<div class="loot"><div class="lh src"><span>Source</span><span class="sl">Location</span><span>Drop Chance</span></div>${rows}</div>`;
}

/** The item's in-game tooltip (tips.ts) under its name, once its file is here; nothing if Blizzard has none. */
async function showTip(id: number): Promise<void> {
  const file = `data/tips/${S.lang}/${id % 64}.json`;
  if (!S.tips.has(file)) S.tips.set(file, get<Tips>(file).catch(() => ({})));
  const lines = (await S.tips.get(file)!)[id], box = document.querySelector<HTMLElement>('#tip');
  if (!lines?.length || !box || S.item !== id) return;
  box.innerHTML = lines.map(([c, l, r]) => `<div class="t${c}"><span>${esc(l)}</span>${r ? `<span>${esc(r)}</span>` : ''}</div>`).join('');
  box.hidden = false;
}
function openItem(id: number, push = true): void {
  if (!S.items[id]) return closeItem();
  const r = itemRef(id);
  S.item = id;
  S.mob = 0;
  const it = S.items[id];
  const cat = S.cats[r.cat]?.label ?? '';
  const flags = it?.[6] ?? 0;
  const own = [flags & 1 ? 'Binds when picked up' : '', it?.[8] ? `Requires level ${it[8]}` : ''].filter(Boolean); // its tooltip says these too
  const sell = it?.[4] ?? 0;
  const fromMob = S.back?.mob ? S.mobById.get(S.back.mob) : undefined;
  const from = fromMob ? mobName(fromMob) : S.back?.route ? H.rows.find((r) => r.zone === S.back?.route)?.name ?? 'the route' : S.back?.dungeon ?? '';
  const seen = r.sp.filter((v): v is number => v !== null && v > 0);
  const span = data().spark.length; // one point an hour: 48 of them is the last 48 hours
  $('#drawer').innerHTML = `
    <button class="close" id="close" aria-label="Close">✕</button>
    ${from ? `<button class="back" id="back" aria-label="Back to ${esc(from)}" title="Back to ${esc(from)}">←</button>` : ''}
    <div class="d-head">${icon(id, 56)}<div><div class="d-name q-${r.q}">${esc(itemName(id))}</div><div class="d-sub">${esc(cat)} · ${houseLabel()}${flags & 4 ? ' · New in Forever' : ''}${own.length ? `<span class="d-own"> · ${esc(own.join(' · '))}</span>` : ''}</div></div></div>
    <div class="d-tip" id="tip" hidden></div>
    <div class="d-prices coins">
    <div class="d-price"><span>${sell ? money(sell) : '<span class="flat">—</span>'}</span><span class="d-chg flat">Vendor Price</span><span></span></div>
    <div class="d-price"><span>${money(r.price)}</span><span class="d-chg flat" title="Average of the cheapest 15% of units listed">Auction Price</span><span class="d-chg">${r.price ? chg(r.chg) : `<span class="flat">not listed${r.gone ? `, last seen ${utc(r.gone)} UTC` : ''}</span>`}</span></div>
    </div>
    ${r.sp.some((v) => v !== null) ? `<h3 class="d-h">Price History</h3>${chart(r)}` : ''}
    <div class="d-stats">
      <div><span>Listed now</span><b>${fmtInt(r.qty)}</b></div>
      <div><span>Stock lasts</span><b>${supply(r)}</b></div>
      <div><span>Sold / day (est.)</span><b>${fmtInt(r.sold)}</b></div>
      <div><span>Gold / day (est.)</span><b class="gold">${money(r.gold, true)}</b></div>
      <div><span>Lowest price (${span}h)</span><b>${seen.length ? money(Math.min(...seen)) : '<span class="flat">—</span>'}</b></div>
      <div><span>Highest price (${span}h)</span><b>${seen.length ? money(Math.max(...seen)) : '<span class="flat">—</span>'}</b></div>
    </div>
    <h3 class="d-h">Drop Sources</h3>
    ${sourcesBlock(r)}
    ${S.lang !== 'en' && it ? `<div class="d-langs"><span>en</span><div>${esc(it[0])}</div></div>` : ''}
    <div class="d-links"><a href="https://www.wowhead.com/forever/item=${r.id}" target="_blank" rel="noopener">View on Wowhead ↗</a></div>`;
  showDrawer();
  void showTip(id);
  $('#drawer').scrollTop = 0;
  if (push) sync();
}

/* ---------- mob drawer: the full loot table ---------- */
/** cut: under the Minimum Drop Percent, so its value shows but isn't counted in the mob's gold. */
interface LootLine { id: number; pct: number; per: number; f: number; value: number; ah: number; cut: boolean }
/** perHour: a drop's value per 100 kills × this, its gold an hour at the mob's kill pace (0: no pace, so "—"). */
function lootRows(list: LootLine[], risk: Map<number, string>, perHour: number): string {
  return list.map((x) => {
    const r = itemRef(x.id);
    const note = x.f & 1 ? 'A quest item: only drops while on the quest'
      : x.f & 2 ? 'Listed as a drop by Forever databases, but nobody has recorded one yet, so the chance is unknown'
        : x.f & 32 ? 'Measured from fewer than 10 looted corpses: a rough figure for now' : '';
    const why = risk.get(x.id);
    const tip = [note, why, x.cut ? `Under your Minimum Drop Percent (${pct(S.cut)}): not counted in gold per hour` : ''].filter(Boolean).join('\n');
    return `<div class="lr${x.value < 1 || x.cut ? ' dim' : ''}${why ? ' at-risk' : ''}" data-item="${x.id}"${tip ? ` title="${esc(tip)}"` : ''}>
      <span class="li">${icon(x.id, 22)}<b class="q-${r.q}">${esc(itemName(x.id))}</b></span>
      <span>${pct(x.pct)}</span>
      <span>${r.sold ? fmtInt(r.sold) : '<span class="flat">—</span>'}</span>
      <span class="gold">${x.f & 1 ? '<span class="flat">—</span>' : perHour ? money(x.value * perHour) : x.value >= 1 ? `${money(x.value / 100)}<small>a kill</small>` : '<span class="flat">—</span>'}${x.f & 1 || x.ah ? '' : `<small>${S.items[x.id]?.[4] ? 'vendor' : 'no vendor price'}</small>`}</span></div>`;
  }).join('') || `<div class="lr sub"><span>No item matches.</span></div>`;
}

/** Whether an item answers a list's filter: every word is in its name, its English name or its kind ("recipe mooncloth"). */
function itemMatches(id: number, query: string): boolean {
  const x = S.items[id], text = norm(`${itemName(id)} ${x?.[0] ?? ''} ${x?.[2] ?? ''}`);
  return norm(query).split(/\s+/).every((w) => text.includes(w));
}
function renderLoot(m: MobView, p: PoolChunk[string]): string {
  const L = S.loot;
  const value = (list: PoolEntry[]): LootLine[] => list.map(([id, pc, per, f]) => {
    const e = f & 1 ? { total: 0, ah: 0 } : earn(id, per * 100);
    return { id, pct: pc, per, f, value: e.total, ah: e.ah, cut: !(f & 1) && pc < S.cut };
  });
  let rows = value(p.l);
  if (L.q) rows = rows.filter((x) => itemMatches(x.id, L.q));
  const list = rows;
  list.sort(L.by === 'chance' ? (a, b) => b.pct - a.pct || b.value - a.value : (a, b) => b.value - a.value || b.pct - a.pct);
  const skins = value(p.s).sort((a, b) => b.value - a.value);
  const lh = `<div class="lh"><span>Item</span><span>Drop Chance</span><span>Sells / day</span><span>Gold / Hour</span></div>`;
  const perHour = m.cap ? m.kph / 100 : 0; // the same pace as the gold per hour at the top, so the rows add up to it
  return `
    <div class="loot">${lh}
      ${lootRows(list, riskItems(m), perHour)}
      <div class="lr total"><span class="li">Raw Gold</span><span></span><span></span><span class="gold">${perHour ? money(m.coin * 100 * perHour) : '<span class="flat">—</span>'}</span></div>
    </div>
    ${S.cut > 0 ? `<p class="d-note">Only drops of ${pct(S.cut)} or more count.</p>` : ''}
    ${skins.length ? `<h3 class="d-h">Skinning Table</h3><div class="loot">${lh}${lootRows(skins, riskItems(m), perHour)}</div>
      <p class="d-note">${S.builtSkin ? 'Included in gold per hour.' : 'Not in gold per hour: add <b>Include › Skinning</b> under Add filter.'}</p>` : ''}`;
}

/** The kills an hour behind a mob's gold an hour, for the hover text on that number. */
function paceTip(m: MobView): string {
  const own = 3600 / m.secs;
  return m.cap < own
    ? `${kphText(m.cap)} kills an hour: its spawns allow only that many (you could kill ${kphText(own)} at ${fmtInt(S.dps)} DPS)`
    : `${kphText(m.kph)} kills an hour at ${fmtInt(S.dps)} DPS, ${durText(m.secs)} a kill`;
}

/** Why a mob is low confidence, one short line per reason. */
/** An item's usual price: the median of its kept hourly prices. */
function usualPrice(id: number): number {
  const seen = itemRef(id).sp.filter((x): x is number => x !== null).sort((a, b) => a - b);
  return seen[seen.length >> 1] ?? 0;
}
/** Why a mob is low confidence, one short line per reason (the board's ⚠ tooltip). */
function warnLines(m: MobView): string[] {
  const out: string[] = [];
  if (m.thin) out.push(`Slow seller: ${itemName(m.thin[1])}, ~${fmtInt(itemRef(m.thin[1]).sold)} sold a day (${m.thin[0]}% of the gold)`);
  if (m.spike) out.push(`Price spike: ${itemName(m.spike[1])}, ${moneyText(itemRef(m.spike[1]).price)} now, usually ${moneyText(usualPrice(m.spike[1]))}`);
  return out;
}
const warnTip = (m: MobView): string => warnLines(m).join('\n');
/** The drops behind a mob's low confidence, each with its reason: their loot table rows are marked. */
function riskItems(m: MobView): Map<number, string> {
  const out = new Map<number, string>();
  if (m.thin) out.set(m.thin[1], `Slow seller: ~${fmtInt(itemRef(m.thin[1]).sold)} sold a day, ${m.thin[0]}% of this mob's gold`);
  if (m.spike) {
    const line = `Price spike: ${moneyText(itemRef(m.spike[1]).price)} now, usually ${moneyText(usualPrice(m.spike[1]))}`;
    const had = out.get(m.spike[1]);
    out.set(m.spike[1], had ? `${had}\n${line}` : line);
  }
  return out;
}

/** Damage an open-world mob does by itself before it's dead. */
const ownDamage = (m: MobView): number => (m.kind === 'w' && m.cap ? pullDamage([[m.hp, m.m[17] ?? 0]]) : 0);
/** What fighting it takes: a mob that hits hard by itself, and what the others near its spawns cost a kill, and add. */
function joinText(m: MobView): string {
  const at = `at ${fmtInt(S.dps)} DPS and ${fmtInt(S.health)} health`;
  const dmg = (d: number): string => (d > 10 * S.health ? 'far more damage than you can take' : `about ${fmtInt(d)} damage`);
  if (m.unsafe && m.unsafe >= (m.points || 1)) return `Too dangerous ${at}: every pull here would do ${dmg(m.worst)} before you've killed it all.`;
  const out: string[] = [];
  const own = ownDamage(m);
  if (own > S.health) out.push(`Hits hard: ${dmg(own)} before it's dead ${at}. Kite it or heal through it; that time isn't in the kills per hour.`);
  if (m.unsafe) out.push(`${fmtInt(m.unsafe)} of its ${fmtInt(m.points)} spawn points pull more than you can take ${at} (${dmg(m.worst)} before it's all dead), so they're skipped.`);
  if (m.fight >= 1) {
    const ids = new Map<number, number>();
    for (const [n, list] of S.fights.pulls?.[m.id]?.[1] ?? []) for (const [npc, k] of list) ids.set(npc, (ids.get(npc) ?? 0) + n * k);
    const names = [...ids].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([npc]) => { const r = S.mobById.get(npc); return r ? mobName(r) : ''; }).filter(Boolean);
    const elites = [...ids.keys()].some((npc) => S.fights.mobs?.[npc]?.[2]);
    out.push(`About ${durText(m.fight)} of each kill is other mobs that come too${names.length ? `: ${esc(names.join(', '))}${ids.size > names.length ? ' and others' : ''}` : ''}${elites ? ', elites included' : ''} (killed and looted${m.joinGold > 0 ? `, +${money(m.joinGold)} a kill` : ''}; they respawn in about 5 minutes).`);
  }
  return out.join(' ');
}
/** How many of a dungeon's mob a run has, for one with no spawns known: a boss not every run has as a share of runs. */
const aRunText = (n: number): string => (n < 0.95 ? `in ${pct(n * 100)} of runs` : `${n >= 1.5 ? 'about ' : ''}${fmtInt(Math.round(n))} a run`);
async function openMob(id: number, push = true): Promise<void> {
  const m = S.mobRows.find((x) => x.id === id);
  if (!m) return closeItem();
  const other = S.mob !== m.id; // a different mob (or coming from an item): start at the top
  if (other) S.loot = { by: 'value', q: '' };
  S.mob = m.id;
  S.item = 0;
  const local = mobName(m.m);
  const from = S.back?.dungeon ?? '';
  $('#drawer').innerHTML = `
    <button class="close" id="close" aria-label="Close">✕</button>
    ${from ? `<button class="back" id="back" aria-label="Back to ${esc(from)}" title="Back to ${esc(from)}">←</button>` : ''}
    <div class="d-head"><div><div class="d-name">${esc(local)}${rankBadge(m.rank)}</div><div class="d-sub">${esc(m.place)} (${esc(KINDS[m.kind])}) · level ${lvlText(m.min, m.max, m.flags)} · ${m.kind === 'd' && (m.flags & 64 || !m.spawns) && m.live ? aRunText(m.live) : m.spawns ? `${fmtInt(m.spawns)} spawn${m.spawns === 1 ? '' : 's'}` : 'spawns unknown'}${m.flags & 1 ? ' · other faction only' : ''}${m.flags & 2 ? ' · world event only' : ''}${local !== m.name ? ` · ${esc(m.name)}` : ''}</div></div></div>
    <div class="d-prices">
    <div class="d-price"><span>${m.cap ? money(m.perHour) : '<span class="flat">—</span>'}</span><span class="d-chg flat">gold per hour</span><span></span></div>
    <div class="d-price"><span>${m.cap ? kphText(m.kph) : '<span class="flat">—</span>'}</span><span class="d-chg flat">kills per hour</span><span></span></div>
    </div>
    ${m.fight >= 1 || m.unsafe || ownDamage(m) > S.health ? `<p class="d-note">${joinText(m)}</p>` : ''}
    <div id="spawnmap"></div>
    <h3 class="d-h">Loot Table <span class="tools">
      <input id="loot-q" type="search" placeholder="Filter items…" value="${esc(S.loot.q)}">
      <span class="seg"><button data-lootby="value" aria-pressed="${S.loot.by === 'value'}">By value</button><button data-lootby="chance" aria-pressed="${S.loot.by === 'chance'}">By chance</button></span>
    </span></h3>
    <div id="loot"><div class="loading">Loading every item this mob drops…</div></div>
    <div class="d-links"><a href="https://www.wowhead.com/forever/npc=${m.id}" target="_blank" rel="noopener">View on Wowhead ↗</a></div>`;
  showDrawer();
  if (other) $('#drawer').scrollTop = 0;
  if (push) sync();
  const p = await pool(m.id).catch(() => null);
  if (S.mob !== m.id) return;
  if (p?.m) void renderSpawnMap(m.id, p.m, true);
  $('#loot').innerHTML = p ? renderLoot(m, p) : '<p class="d-note">Couldn\'t load the loot table. Try again in a minute.</p>';
}
async function refreshLoot(): Promise<void> {
  const m = S.mobRows.find((x) => x.id === S.mob);
  if (!m) return;
  $('#loot').innerHTML = renderLoot(m, await pool(m.id));
  document.querySelectorAll<HTMLElement>('[data-lootby]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lootby === S.loot.by)));
}

/** The open mob's spawn points on its zone's map (the zone with the most of them first; others as tabs). */
async function renderSpawnMap(id: number, points: Record<string, number[]>, fresh = false): Promise<void> {
  const maps = await (S.maps ??= get<Maps>('data/maps.json').catch((): Maps => ({})));
  if (S.mob !== id) return;
  const zones = Object.keys(points).filter((z) => maps[z]).sort((a, b) => (points[b]?.length ?? 0) - (points[a]?.length ?? 0));
  if (fresh || !zones.includes(S.mapZone)) S.mapZone = zones[0] ?? '';
  const zone = S.mapZone;
  const map = maps[zone];
  const pts = points[zone] ?? [];
  if (!map) return void ($('#spawnmap').innerHTML = '');
  const dots: string[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) dots.push(`<i style="left:${(pts[i]! / 10).toFixed(1)}%;top:${(pts[i + 1]! / 10).toFixed(1)}%"></i>`);
  const tabs = zones.length > 1 ? `<div class="seg mmap-tabs">${zones.map((z) => `<button data-mapzone="${z}" aria-pressed="${z === zone}">${esc(maps[z]![1])} (${fmtInt((points[z]?.length ?? 0) / 2)})</button>`).join('')}</div>` : '';
  $('#spawnmap').innerHTML = `<h3 class="d-h">Spawn Locations</h3>${tabs}
    <div class="mmap"><img src="data/maps/${map[0]}.webp" alt="Map of ${esc(map[1])}" loading="lazy">${dots.join('')}</div>`;
}

/**
 * While the side panel is open the page behind it doesn't scroll, so the scrollbar at the window's edge (the panel's)
 * scrolls the panel. The page keeps the room its scrollbar took, so nothing behind the panel shifts.
 */
function lockPage(on: boolean): void {
  const root = document.documentElement;
  if (on === root.classList.contains('locked')) return;
  document.body.style.paddingRight = on ? `${window.innerWidth - root.clientWidth}px` : '';
  root.classList.toggle('locked', on);
}
function showDrawer(): void {
  lockPage(true);
  const d = $('#drawer');
  d.classList.remove('wide');
  d.classList.add('on');
  d.setAttribute('aria-hidden', 'false');
  $('#scrim').classList.add('on');
}
function closeItem(): void {
  S.back = null;
  H.open = '';
  D.open = '';
  H.play.on = false;
  S.mob = 0;
  S.item = 0;
  const d = $('#drawer');
  d.classList.remove('on');
  d.setAttribute('aria-hidden', 'true');
  $('#scrim').classList.remove('on');
  lockPage(false);
  sync();
}

/* ---------- state: the view in the URL path, the auction house in its hash, preferences in local storage ---------- */
/** What a URL shows: /grinding, /grinding/mob/1837, /grinding/item/2589, /herbing, /herbing/felwood, /herbing/item/8846.
 *  An item link names its tab, so it opens where it was shared from (a bare /item/2589 opens on the last tab used). */
interface View { mode?: 'grind' | Gather | 'dung'; mob?: number; item?: number; route?: string; dungeon?: string }
const slug = (name: string): string => norm(name).replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function readPath(path: string): View {
  const [a, b, c] = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (a === 'item' && Number(b) > 0) return { item: Number(b) };
  if (a === 'grinding' && b === 'mob' && Number(c) > 0) return { mode: 'grind', mob: Number(c) };
  const tab = a === 'herbing' ? 'herb' : a === 'mining' ? 'mine' : a === 'grinding' ? 'grind' : null;
  if (tab && b === 'item' && Number(c) > 0) return { mode: tab, item: Number(c) };
  if (a === 'mob' && Number(b) > 0) return { mode: 'grind', mob: Number(b) }; // briefly the mob links' form
  if (tab === 'herb' || tab === 'mine') return { mode: tab, ...(b ? { route: b } : {}) };
  if (a === 'grinding') return { mode: 'grind' };
  if (a === 'dungeons') return { mode: 'dung', ...(b ? { dungeon: b } : {}) };
  return {};
}
const herbMode = (): boolean => !$('#herbs').hidden;
function pathFor(): string {
  if (dungeonOn() && !S.item && !S.mob) return D.open ? `/dungeons/${slug(D.open)}` : D.want ? `/dungeons/${D.want}` : '/dungeons';
  if (S.item) return `/${herbMode() ? GATHER[H.kind].url : 'grinding'}/item/${S.item}`;
  if (S.mob) return `/grinding/mob/${S.mob}`;
  if (!herbMode()) return '/grinding';
  const row = H.open ? H.rows.find((r) => r.zone === H.open) : undefined;
  const u = GATHER[H.kind].url;
  return row ? `/${u}/${slug(row.name)}` : H.want ? `/${u}/${H.want}` : `/${u}`;
}
/** An old link's hash (#us-110, #us-110-mob-1837, #us-110-item-2589): read once, then dropped from the URL. */
function parseHash(h: string): { house: string; mob?: number; item?: number } | null {
  const m = /^([a-z]+-\d+)(?:-(?:items|mob-(\d+)|item-(\d+)))?$/.exec(h.replace(/^#/, ''));
  if (!m?.[1]) return null;
  return { house: m[1], ...(m[2] ? { mob: +m[2] } : {}), ...(m[3] ? { item: +m[3] } : {}) };
}
/** Puts the view in the URL path: a new page (a panel opened or closed, a tab switched) is a history entry, so the
 *  browser's back button steps back through them. The auction house isn't in the URL; the browser remembers it. */
let showing = false; // applying a URL: it already says what's shown
function sync(): void {
  if (!S.meta || showing) return; // still starting, or applying a URL
  const path = pathFor();
  if (path !== location.pathname + location.hash) {
    if (path !== location.pathname && S.booted) history.pushState(null, '', path);
    else history.replaceState(null, '', path);
  }
  save();
}
/** Shows what a URL names: its tab, and its panel (or none). */
function show(v: View): void {
  showing = true;
  try {
    if (v.mode) setMode(v.mode);
    if (v.item) { H.open = ''; openItem(v.item, false); }
    else if (v.mob) void openMob(v.mob, false);
    else if (v.route && herbMode()) openRouteNamed(v.route);
    else if (v.dungeon && dungeonOn()) { const row = D.rows.find((r) => slug(r.name) === v.dungeon); if (row) openDungeon(row.name); else D.want = v.dungeon; }
    else if (S.item || S.mob || H.open || D.open) closeItem();
  } finally { showing = false; }
  sync();
}
/** Opens a herb loop by its URL name (felwood), once the loops are ranked. */
function openRouteNamed(name: string): void {
  const row = H.rows.find((r) => slug(r.name) === name);
  if (row) void openRoute(row.zone);
  else H.want = name;
}
window.addEventListener('popstate', () => { if (S.meta) show(readPath(location.pathname)); });
interface Saved { h?: string; lang?: string; mf?: string[]; d?: number; c?: number; ly?: number; tr?: number; gd?: number; db?: string; dg?: string; dr?: string; du?: string; hl?: number }
function save(): void {
  try {
    const s: Saved = { h: S.house?.key, lang: S.lang, mf: [...S.mfilters], d: S.dps, c: S.cut, ly: S.hops, tr: S.travel, hl: S.health, gd: S.gdps, db: $<HTMLSelectElement>('#dboxes').value, dg: $<HTMLSelectElement>('#dgather').value, dr: $<HTMLSelectElement>('#dreals').value, du: $<HTMLSelectElement>('#drun').value };
    localStorage.setItem(STORE, JSON.stringify(s));
  } catch { /* storage unavailable: preferences just aren't remembered */ }
}
function load(): Saved {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '{}') as Saved;
  } catch {
    return {};
  }
}
function refilter(): void {
  S.limit = PAGE;
  S.msort = null;
  renderFilters();
  renderTable();
  sync();
}
function toggle(set: Set<string>, id: string): void {
  if (set.has(id)) set.delete(id);
  else set.add(id);
}

/* ---------- gathering routes: herbs and ore ---------- */
/** The Herbing and Mining tabs share one board, panel and map; what differs: */
type Gather = 'herb' | 'mine';
const GATHER = {
  herb: { node: 'h', url: 'herbing', data: 'data/routes', store: 'ff:herbs', skill: 'Herbalism', perHour: 'Plants / Hour', top: 'Top Herbs',
    list: 'Herbs', item: 'Herb', perLoop: 'plants per loop', spots: 'herb spots', can: 'Can grow', search: 'Search zones or herbs…', thing: 'zone or herb' },
  mine: { node: 'o', url: 'mining', data: 'data/routes/ore', store: 'ff:ores', skill: 'Mining', perHour: 'Veins / Hour', top: 'Top Ore',
    list: 'Ore', item: 'Item', perLoop: 'veins per loop', spots: 'ore veins', can: 'Can be', search: 'Search zones or ore…', thing: 'zone or ore' },
} as const;
// The Herbing tab: every zone's best herbing loop for the settings, ranked by gold per hour at this house; a route's
// panel draws the loop on the zone's map with a rider that plays it through.
/** A loop priced at this house. */
const herbCols = (): Col[] => [
  { key: 'rk', label: '#', cls: 'col-rk', nosort: true },
  { key: 'name', label: 'Location', l: true },
  { key: 'perHour', label: 'Gold / Hour' },
  { key: 'herbs', label: GATHER[H.kind].perHour, cls: 'col-ah' },
  { key: 'lap', label: 'Lap Duration', cls: 'col-lap' },
  { key: 'top', label: GATHER[H.kind].top, l: true, cls: 'col-drops', nosort: true },
  { key: 'skill', label: 'Skill', cls: 'col-pool' },
];
const HERB_SORT: Sort = ['perHour', -1];
/** About how many zones have a herb loop: the herb board's placeholder rows while it loads. */
const HERB_ZONES = 38;
/** Columns that sort smallest first on the first click (the rest: biggest first). */
const HERB_ASC = new Set(['name', 'lap', 'skill']);
interface HerbRow { zone: string; name: string; loop: number; sum: Ridden; perHour: number; items: [number, number, number][] }
const H = {
  /** which tab the board shows */
  kind: 'herb' as Gather,
  /** a placeholder row, shown while a tab's loops load */
  skeleton: '',
  index: new Map<Gather, Promise<RoutesIndex>>(),
  nodes: null as Promise<NodesFile> | null,
  /** a loop's lines, by kind and zone */
  lines: new Map<string, Promise<RouteLines>>(),
  rows: [] as HerbRow[],
  /** The herb board's sort, when not the default (gold per hour, most first). */
  sort: null as Sort | null,
  /** A loop the URL asked for before the loops were ranked (its URL name). */
  want: '',
  /** The herb board's search. */
  q: '',
  run: 0,
  open: '',
  play: { t: 0, total: 0, on: false, last: 0, frames: [] as [number, number, number, number, number, number][],
    /** when each stop starts on the timeline, and its site; and the line's points with the time each is reached */
    stops: [] as [number, number][], pts: [] as [number, number, number][] },
  /** the herb (item) each spot on the open loop is shown with */
  /** The route map's view: zoom, and the map point (% across, % down) at its top-left corner; fit: the loop's view. */
  view: { z: 1, x: 0, y: 0 },
  /** The open zone's continent and box, for placing its minimap tiles; the tiles already placed. */
  mini: { map: 0, box: [0, 0, 0, 0] as [number, number, number, number], tiles: new Map<string, HTMLImageElement | null>() },
  /** The area the minimap canvas holds (map %), the zoom it was drawn at, and whether a tile has arrived since. */
  miniDrawn: null as { x: number; y: number; span: number; z: number; stale: boolean } | null,
  miniFrame: 0,
  fit: { z: 1, x: 0, y: 0 },
  /** While the lap plays the view stays over the rider: whether it does (until the map is dragged), the zoom it's still
   *  going to (0: there), and how far off the rider it still is (map %). */
  follow: { on: false, to: 0, x: 0, y: 0 },
};
/** Show the route map at a zoom and position (kept inside the map). Dots, line and rider keep their size. */
const MAX_ZOOM = 40;
const TILE_YD = 1600 / 3;
/** The game's minimap pictures under the view, blended in as the map zooms past 2.5× (fully at 5×). Tiles load only
 *  once they come into view; a tile missing (open sea) just stays hidden.
 *  They're drawn into one canvas (separate tile images would each be rasterized on their own while zooming, and their
 *  seams would flicker) that covers the view and a view's width and height around it, at the zoom it was drawn for. It
 *  moves with the map, so panning needs no drawing: the canvas is drawn again only when the view nears its edge or the
 *  zoom has changed enough to blur it, and at most once a frame. */
function placeMinimap(): void {
  const canvas = document.getElementById('rmini') as HTMLCanvasElement | null;
  if (!canvas) return;
  const { z, x, y } = H.view, span = 100 / z, d = H.miniDrawn;
  canvas.style.opacity = String(Math.min(0.92, Math.max(0, (z - 2.5) / 2.5)));
  if (z < 2.5) return;
  const inside = d && Math.max(0, x) >= d.x - 0.01 && Math.max(0, y) >= d.y - 0.01 && Math.min(100, x + span) <= d.x + d.span + 0.01 && Math.min(100, y + span) <= d.y + d.span + 0.01;
  if (inside && z / d.z < 1.4 && d.z / z < 1.4 && !d.stale) return;
  if (!H.miniFrame) H.miniFrame = requestAnimationFrame(drawMinimap);
}
function drawMinimap(): void {
  H.miniFrame = 0;
  const canvas = document.getElementById('rmini') as HTMLCanvasElement | null, frame = document.getElementById('rmap');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !frame || !ctx) return;
  const { z, x, y } = H.view, { map, box, tiles } = H.mini;
  const span = 100 / z;
  // The area drawn: the view and a view's span around it, kept on the map.
  const dSpan = Math.min(100, span * 3), dx = Math.min(100 - dSpan, Math.max(0, x - span)), dy = Math.min(100 - dSpan, Math.max(0, y - span));
  // Its pixels: as sharp as the screen at this zoom, within what a canvas can hold.
  const dpr = window.devicePixelRatio || 1, scale = Math.min(1, 4096 / ((dSpan / span) * Math.max(frame.clientWidth, frame.clientHeight) * dpr));
  const cw = Math.round((dSpan / span) * frame.clientWidth * dpr * scale), ch = Math.round((dSpan / span) * frame.clientHeight * dpr * scale);
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  Object.assign(canvas.style, { left: `${dx}%`, top: `${dy}%`, width: `${dSpan}%`, height: `${dSpan}%` });
  ctx.clearRect(0, 0, cw, ch);
  ctx.imageSmoothingQuality = 'high';
  H.miniDrawn = { x: dx, y: dy, span: dSpan, z, stale: false };
  const [minX, minY, maxX, maxY] = box, w = maxY - minY, h = maxX - minX;
  const toX = (pct: number): number => ((pct - dx) / dSpan) * cw, toY = (pct: number): number => ((pct - dy) / dSpan) * ch;
  // The world yards the drawn area covers, with a little margin.
  const yHi = maxY - ((dx - 1) / 100) * w, yLo = maxY - ((dx + dSpan + 1) / 100) * w;
  const xHi = maxX - ((dy - 1) / 100) * h, xLo = maxX - ((dy + dSpan + 1) / 100) * h;
  for (let col = Math.floor(32 - yHi / TILE_YD); col <= Math.floor(32 - yLo / TILE_YD); col++)
    for (let row = Math.floor(32 - xHi / TILE_YD); row <= Math.floor(32 - xLo / TILE_YD); row++) {
      const key = `${col}_${row}`;
      let img = tiles.get(key);
      if (img === undefined) {
        const im = new Image();
        im.src = `data/minimap/${map}/${key}.webp`;
        // A tile arriving later: draw again (once a frame however many arrive).
        im.onload = (): void => { if (H.mini.tiles !== tiles) return; if (H.miniDrawn) H.miniDrawn.stale = true; placeMinimap(); };
        im.onerror = (): void => { tiles.set(key, null); };
        tiles.set(key, (img = im));
      }
      if (!img?.complete || !img.naturalWidth) continue;
      const tx = (32 - row) * TILE_YD, ty = (32 - col) * TILE_YD; // the tile's north-west corner
      // Edges rounded outward to whole pixels: neighbours meet or overlap by a pixel, never leave a gap.
      const l = Math.floor(toX(((maxY - ty) / w) * 100)), t = Math.floor(toY(((maxX - tx) / h) * 100));
      const r = Math.ceil(toX(((maxY - ty + TILE_YD) / w) * 100)), b = Math.ceil(toY(((maxX - tx + TILE_YD) / h) * 100));
      ctx.drawImage(img, l, t, r - l, b - t);
    }
}
function setView(v: { z: number; x: number; y: number }): void {
  // Zoomed all the way out is the loop's own view: the rest of the zone has nothing to show.
  if (v.z <= H.fit.z * 1.0001) v = H.fit;
  const z = Math.min(MAX_ZOOM, Math.max(1, v.z)), span = 100 / z;
  const past = H.follow.on && v !== H.fit ? span / 2 : 0; // a rider by the map's edge stays in the middle too
  H.view = { z, x: Math.min(100 - span + past, Math.max(-past, v.x)), y: Math.min(100 - span + past, Math.max(-past, v.y)) };
  const el = document.getElementById('rview');
  if (!el) return;
  el.style.transform = `scale(${z}) translate(${-H.view.x}%, ${-H.view.y}%)`;
  el.style.setProperty('--z', String(z));
  document.getElementById('rmap')?.classList.toggle('near', z >= 3);
  placeMinimap();
  placeRider();
}
/** Zoom by a factor, keeping the map point under (fx, fy) (0..1 across the frame) where it is. */
function zoomAt(factor: number, fx = 0.5, fy = 0.5): void {
  H.follow.to = 0;
  if (H.follow.on) fx = fy = 0.5;
  const { z, x, y } = H.view, nz = Math.min(MAX_ZOOM, Math.max(1, z * factor));
  const px = x + (fx * 100) / z, py = y + (fy * 100) / z;
  setView({ z: nz, x: px - (fx * 100) / nz, y: py - (fy * 100) / nz });
}
/** The settings are kept per tab: a character's herbalism and mining skills differ. */
function saveSettings(kind: Gather): void {
  try { localStorage.setItem(GATHER[kind].store, JSON.stringify({ skill: +$<HTMLInputElement>('#hskill').value, speed: +$<HTMLSelectElement>('#hspeed').value, fall: +$<HTMLSelectElement>('#hfall').value, glove: $<HTMLSelectElement>('#hglove').value, bounty: +$<HTMLSelectElement>('#hbounty').value })); } catch { /* not remembered */ }
}
function loadSettings(kind: Gather): void {
  try {
    const h = JSON.parse(localStorage.getItem(GATHER[kind].store) ?? '{}') as { skill?: number; speed?: number; fall?: number; glove?: string; bounty?: number };
    $<HTMLInputElement>('#hskill').value = String(h.skill ?? 300);
    if (h.speed) $<HTMLSelectElement>('#hspeed').value = String(h.speed);
    if (h.fall !== undefined) $<HTMLSelectElement>('#hfall').value = String(h.fall);
    // Lotus Claw is an herbalism enchant: mining's gloves have only the skill ones.
    $('#hglove').querySelector<HTMLOptionElement>('option[value="lotus"]')!.hidden = kind !== 'herb';
    $<HTMLSelectElement>('#hglove').value = h.glove === 'lotus' && kind !== 'herb' ? '0' : (h.glove ?? '0');
    $<HTMLSelectElement>('#hbounty').value = String(h.bounty ?? 0);
  } catch { /* defaults */ }
  $('#hskill-label').textContent = GATHER[kind].skill;
  $<HTMLInputElement>('#hq').placeholder = GATHER[kind].search;
}
const routesIndex = (): Promise<RoutesIndex> => { let p = H.index.get(H.kind); if (!p) H.index.set(H.kind, (p = get<RoutesIndex>(`${GATHER[H.kind].data}/index.json`))); return p; };
/** What one unit of an item earns at this house: what units really sold for after the AH cut, or the vendor price
 *  when that pays more (the loot tables' rule, per unit). */
function unitValue(id: number): number {
  const sell = S.items[id]?.[4] ?? 0;
  const r = S.byId.get(id);
  if (!r?.price || r.sold < 5 || S.items[id]?.[5] === 'v' || S.items[id]?.[1] === 'P') return sell;
  return Math.max(sell, Math.min(r.price, r.gold / r.sold) * AH_CUT);
}
/** The settings, as the precomputed loops number them: travel, fall, and the highest skill step at or under the skill; one
 *  combination without layer swaps and one with. */
function herbSettings(ix: RoutesIndex): { skill: number; combos: number[]; stopSecs: number; remount: number } | null {
  const glove = +$<HTMLSelectElement>('#hglove').value || 0; // +2 or +5 skill (Lotus Claw: none)
  const skill = Math.min(300, Math.max(1, Math.round(+$<HTMLInputElement>('#hskill').value || 300))) + glove;
  const speed = ix.speeds.indexOf(+$<HTMLSelectElement>('#hspeed').value), fall = +$<HTMLSelectElement>('#hfall').value || 0;
  let step = -1;
  ix.skills.forEach((v, i) => { if (v <= skill) step = i; });
  if (speed < 0 || step < 0) return null;
  const sp = ix.speeds[speed]!;
  const remount = sp >= 11 ? 3 : sp > 7 ? 1.5 : 0;
  const combos = ix.hops.map((_, hop) => ((hop * ix.speeds.length + speed) * ix.falls.length + fall) * ix.skills.length + step);
  return { skill, combos, stopSecs: 2 + remount, remount };
}
/** An hour of a loop at the page's settings: the seconds a lap takes and rides, the plants or veins and fights' health a lap,
 *  and the units an hour of each item. */
interface Ridden { lap: number; ride: number; spots: number; skill: number; nodes: number; hp: number; units: [number, number][]; /** nodes an hour an item is what's picked for */ from: Map<number, number>; swaps: number }
function ridden([rideAt, spots, skill, roadHp, pools]: RouteSummary, ix: RoutesIndex, remount: number, swaps: number): Ridden {
  const ride = Math.max(1, rideAt + roadHp * (1 / S.dps - 1 / ix.dps)), types = pools.map(([id]) => ix.types[id]!);
  const { lap, nodes } = hourOf(ride, pools.map(([, up, on, hp, aside], i) => ({ up, on, respawn: types[i]![1] || 300, secs: aside + 2 * (types[i]![2] || 1) + remount + hp / S.dps })), swaps);
  const units = new Map<number, number>(), from = new Map<number, number>(), a = lap / 3600;
  nodes.forEach((n, i) => { for (const [item, pct, u] of types[i]![0]) { units.set(item, (units.get(item) ?? 0) + n * (pct / 100) * u * (types[i]![2] || 1)); if (pct >= 50) from.set(item, (from.get(item) ?? 0) + n); } });
  return { lap, ride, spots, skill, nodes: nodes.reduce((t, n) => t + n, 0) * a, hp: roadHp + nodes.reduce((t, n, i) => t + n * pools[i]![3], 0) * a, units: [...units], from, swaps };
}
/** Forever's new nodes whose yields are estimates (nodes.ts): Heavy Thorium Vein. */
const ESTIMATED_NODES = new Set([-4201]);
/** Forever's Scarce materials (Bountiful Harvest makes each rank 20% likelier), one a tier of herbs: Frilled Lichen, Rosecap,
 *  Stranglevine. */
const SCARCE = new Set([249399, 249424, 249274]);
/** Lotus Claw: Death Lotus from any herb gathered in Mount Hyjal; 7% of Demonsage gathers had one (Wowhead's looter). */
const LOTUS = { item: 248822, chance: 0.07, zone: '616' };
/** A precomputed loop at this house's prices. */
function priced(zone: string, name: string, loop: number, sum: Ridden): HerbRow {
  const bounty = 1 + 0.2 * (+$<HTMLSelectElement>('#hbounty').value || 0);
  const per = sum.units.map(([id, u]): [number, number] => [id, SCARCE.has(id) ? u * bounty : u]);
  if (H.kind === 'herb' && zone === LOTUS.zone && $<HTMLSelectElement>('#hglove').value === 'lotus') per.push([LOTUS.item, ((sum.nodes * 3600) / sum.lap) * LOTUS.chance]);
  const items = per.map(([id, u]): [number, number, number] => [id, u, u * unitValue(id)]).sort((x, y) => y[2] - x[2]);
  return { zone, name, loop, sum, perHour: items.reduce((v, x) => v + x[2], 0), items };
}
/** The board: every zone's precomputed loop for the settings, priced at this house. Nothing is worked out here. */
async function renderHerbs(): Promise<void> {
  if (!S.data) return;
  const run = ++H.run;
  saveSettings(H.kind);
  const ix = await routesIndex();
  if (run !== H.run) return;
  const set = herbSettings(ix);
  if (!set) { H.rows = []; renderHerbTable(`Loops start at ${GATHER[H.kind].skill.toLowerCase()} ${ix.skills[0]}.`); return; }
  // Of the loops worked out, and as many layer swaps as pay up to the setting (on a long loop they can cost some), the best.
  H.rows = Object.entries(ix.zones).flatMap(([zone, z]) => {
    const rows = [...new Set(set.combos.map((c) => z.combos[c] ?? -1))].flatMap((loop) => { const sum = z.loops[loop]; return sum ? LAYER_HOPS.filter((n) => n <= S.hops).map((n) => priced(zone, z.name, loop, ridden(sum, ix, set.remount, n))) : []; });
    return rows.length ? [rows.reduce((a, b) => (b.perHour > a.perHour ? b : a))] : [];
  }).filter((r) => r.perHour > 0);
  renderHerbTable();
  if (H.want) { const want = H.want; H.want = ''; openRouteNamed(want); }
}
function renderHerbTable(empty = `No ${GATHER[H.kind].thing} matches. Try another search.`): void {
  const [skey, sdir] = H.sort ?? HERB_SORT;
  $('#hgrid thead').innerHTML = head(herbCols(), skey, sdir, 'hsort');
  const val = (r: HerbRow): number => skey === 'lap' ? r.sum.lap : skey === 'herbs' ? r.sum.nodes / r.sum.lap : skey === 'skill' ? r.sum.skill : r.perHour;
  const q = norm(H.q);
  const rows = H.rows.filter((r) => !q || norm(r.name).includes(q) || r.items.some(([id]) => norm(itemName(id)).includes(q)))
    .sort((x, y) => (skey === 'name' ? sdir * x.name.localeCompare(y.name) : sdir * (val(x) - val(y))) || y.perHour - x.perHour);
  $('#hgrid tbody').innerHTML = !rows.length ? `<tr><td class="empty" colspan="7">${esc(empty)}</td></tr>` : rows.map(({ zone, name, sum, perHour, items }, i) => `<tr data-route="${zone}">
      <td class="rk col-rk">${i + 1}</td>
      <td class="item mob"><b>${esc(name)}</b><small>${fmtInt(sum.spots)} spawn${sum.spots === 1 ? '' : 's'}</small></td>
      <td class="gold big">${money(perHour, true)}</td>
      <td class="col-ah">${fmtInt((sum.nodes * 3600) / sum.lap)}</td>
      <td class="col-lap">${sum.lap < 59.5 ? `${Math.round(sum.lap)} s` : `${Math.round(sum.lap / 60)} min`}</td>
      <td class="col-drops l"><div class="chips-ic">${items.slice(0, 3).map(([id]) => `<span class="ic-q q-${itemRef(id).q}" title="${esc(itemName(id))}">${icon(id, 28)}</span>`).join('')}</div></td>
      <td class="col-pool">${sum.skill}</td></tr>`).join('');
}
/** A route's panel: the loop on the zone's map with a rider, and what it earns. */
async function openRoute(zone: string): Promise<void> {
  S.mob = 0; S.item = 0; S.back = null;
  H.open = zone;
  H.play.on = false;
  const row = H.rows.find((r) => r.zone === zone);
  if (!row) return;
  sync();
  const g = GATHER[H.kind], lk = `${H.kind}/${zone}`;
  let lines = H.lines.get(lk);
  if (!lines) H.lines.set(lk, (lines = get<RouteLines>(`${g.data}/${zone}.json`)));
  const [nodes, maps, all, ix] = await Promise.all([(H.nodes ??= get<NodesFile>('data/nodes.json')), (S.maps ??= get<Maps>('data/maps.json').catch((): Maps => ({}))), lines, routesIndex()]);
  // Round the paths' corners (they come from a grid, so they turn in sharp 45° steps): the line and the
  // rider both follow the smoothed curve.
  // The paths step from square to square of a 4 yd grid. Detail under 1.5 squares is that staircase, not the way, so
  // it goes before the corners are rounded. Line units are 0.01% of the map, whose box is in yards.
  const zb = nodes.zones[zone]!.box, ydPerUnit = Math.max(zb[3] - zb[1], zb[2] - zb[0]) / 10000;
  const [seen, drawn] = all[row.loop] ?? [];
  const legs = drawn?.map(([site, stop, secs, l]): [number, number, number, number[]] => [site, stop, secs, smooth(simplify(l, 6.25 / ydPerUnit))]);
  const map = maps[zone];
  const set = herbSettings(ix);
  if (H.open !== zone || !seen || !legs || !map || !set) return;
  const { sum, perHour, items } = row;
  const sites = nodes.zones[zone]!.sites;
  const on = new Set(seen);
  // Every spot gets the same marker: whether a node is up there, and so which, is down to the spawn pools. Its
  // tooltip names what can be there (herbs by what they give, veins by name). Spots left out are faded.
  const spots = sites.map((st, i) => {
    const can = [...new Set(st[2].flatMap((id) => { const t = nodes.types[id]; if (t?.[1] !== g.node) return []; const item = t[3][0]?.[0]; return [g.node === 'h' && item ? itemName(item) : t[0]]; }))];
    if (!can.length) return '';
    return `<span class="rspot ${on.has(i) ? 'on' : 'off'}" data-si="${i}" style="left:${st[0]}%;top:${st[1]}%" title="${g.can}: ${esc(can.join(', '))}">${g.node === 'h' ? LEAF : PICK}</span>`;
  }).join('');
  // Nodes new in Forever with estimated yields (Heavy Thorium Vein; Demonsage's and Marefoil's were recorded): the panel says so.
  const estimated = [...new Set(seen.flatMap((i) => sites[i]![2].filter((id) => ESTIMATED_NODES.has(id) && nodes.types[id]?.[1] === g.node).map((id) => nodes.types[id]![0])))];
  const line = legs.flatMap((l) => l[3]).join(' ').replace(/(\d+) (\d+)/g, '$1,$2');
  const lapMin = sum.lap / 60;
  // How an hour's herbs come from its plants: "31 plants, 2–6 each" (a pick is a roll; the hour counts its average).
  const amounts = new Map(seen.flatMap((i) => sites[i]![2].flatMap((id) => nodes.types[id]?.[3] ?? [])).flatMap(([item, , , a]) => (a ? [[item, a] as const] : [])));
  const rangeText = ([least = 1, ...chances]: number[]): string => `${least}–${least + chances.length - 1}`;
  const roll = [...amounts.values()][0];
  const gives = (id: number, u: number): string => { const n = sum.from.get(id) ?? 0; return n >= 0.5 ? `<small>${n < 10 ? +n.toFixed(1) : fmtInt(n)} ${g.node === 'h' ? 'plants' : 'veins'}${amounts.has(id) ? `, ${rangeText(amounts.get(id)!)} each` : ` × ${+(u / n).toFixed(1)}`}</small>` : ''; };
  $('#drawer').innerHTML = `
    <button class="close" id="close" aria-label="Close">✕</button>
    <div class="d-head"><div><div class="d-name">${esc(map[1])}</div><div class="d-sub">${g.skill} ${set.skill} · ${houseLabel()}</div></div></div>
    <div class="d-prices">
      <div class="d-price"><span>${money(perHour)}</span><span class="d-chg flat">gold per hour</span><span></span></div>
      <div class="d-price"><span>${sum.nodes < 10 ? +sum.nodes.toFixed(1) : fmtInt(sum.nodes)}</span><span class="d-chg flat">${g.perLoop}</span><span></span></div>
      <div class="d-price"><span>${lapMin < 10 ? lapMin.toFixed(1) : Math.round(lapMin)} min</span><span class="d-chg flat">per loop</span><span></span></div>
    </div>
    <h3 class="d-h">Route</h3>
    <div class="rmap" id="rmap"><div class="rview" id="rview"><img src="data/maps/${map[0]}-hd.webp" onerror="this.onerror=null;this.src='data/maps/${map[0]}.webp'" alt="Map of ${esc(map[1])}" draggable="false"><canvas class="rmini" id="rmini"></canvas>
      <svg viewBox="0 0 10000 10000" preserveAspectRatio="none" aria-hidden="true"><polyline class="rshade" points="${line}"/><polyline class="rline" points="${line}"/><polyline class="rdone" id="rdone" points=""/></svg>
      ${spots}<span class="rider" id="rider"><svg viewBox="-12 -12 24 24"><path d="M10,0 L-7,7.5 L-3.5,0 L-7,-7.5 Z"/></svg></span></div>
      <div class="rzoom"><button data-zoom="in" aria-label="Zoom in">+</button><button data-zoom="out" aria-label="Zoom out">−</button></div></div>
    <div class="rplay">
      <button class="rbtn" id="rplay" aria-label="Play">${PLAY}</button>
      <input id="rscrub" type="range" min="0" max="1000" value="0" aria-label="Where on the lap">
      <span class="rtime" id="rtime"></span>
      <button class="rbtn" id="rreset" aria-label="Back to the start" title="Back to the start">${RESET}</button>
    </div>
    <h3 class="d-h">${g.list}</h3>
    <div class="loot"><div class="lh herbs"><span>${g.item}</span><span>Per Hour</span><span>Gold / Hour</span></div>
      ${items.filter(([, u]) => u >= 0.5).map(([id, u, c]) => `<div class="lr herbs" data-item="${id}"><span class="li">${icon(id, 22)}<span class="lx"><b class="q-${itemRef(id).q}">${esc(itemName(id))}</b>${gives(id, u)}</span></span><span>${fmtInt(u)}</span><span class="gold">${money(c)}</span></div>`).join('')}</div>
    ${roll ? `<p class="d-note">A plant gives ${rangeText(roll).replace('–', ' to ')} herbs: ${roll.slice(1).map((c, i) => `${roll[0]! + i} (${Math.round(c)}%)`).join(', ')}.</p>` : ''}
    <p class="d-note">Ride the line and watch the minimap: a ${g.node === 'h' ? 'plant' : 'vein'} up within ${ix.sight} yards shows there. Turn off for those at the marked spots, and ride past the spots with nothing up. That's ${durText(sum.ride)} on the line and ${durText(sum.lap - sum.ride)} turning off and ${g.node === 'h' ? 'picking' : 'mining'} a lap${sum.hp >= 1 ? ', fights included' : ''} (${g.node === 'h' ? `${set.stopSecs} s a plant${set.remount ? `, ${set.remount} of them to remount` : ''}` : `2 s a swing, several swings a vein${set.remount ? `, ${set.remount} s to remount` : ''}`}). ${sum.hp >= 1 ? `About ${durText(sum.hp / S.dps)} of each lap is fighting mobs, ones you ride past and ones by the spots (at ${fmtInt(S.dps)} DPS); the route rides around their camps where that's quicker. ` : ''}A picked ${g.node === 'h' ? 'plant' : 'vein'} comes back about 5 minutes later somewhere in its part of the zone, often out of sight of this loop${sum.swaps ? `; each of ${sum.swaps} layer swap${sum.swaps > 1 ? 's' : ''} an hour finds them all back` : S.hops ? '; layer swaps don\'t pay on a loop this long' : ''}. Grey dots are ${g.spots} this loop leaves out.${g.node === 'o' ? ' Many veins are in caves and mines: the route rides into them.' : ''} ${g.node === 'h' ? 'Hover a spot to see what can grow there.' : 'Hover a spot to see which veins it can have.'}${estimated.length ? ` ${esc(estimated.join(', '))} ${estimated.length > 1 ? 'are' : 'is'} new in Forever: what ${estimated.length > 1 ? 'they give' : 'it gives'} a gather is estimated until it's recorded.` : ''}</p>`;
  const r = { legs: legs.map(([site, stop, secs, l]) => ({ site, stop, secs, line: l })) };
  // The timeline: the rider never stops. A spot's expected gathering time (only some spots have a herb up) is spread
  // over the ride after it, so a loop still takes its full time.
  const frames: typeof H.play.frames = [], stops: [number, number][] = [], linePts: [number, number, number][] = [];
  let t = 0;
  for (const l of r.legs) {
    const pts = l.line;
    if (pts.length < 2) continue;
    stops.push([t, l.site]);
    linePts.push([pts[0]!, pts[1]!, t]);
    let len = 0;
    for (let i = 2; i + 1 < pts.length; i += 2) len += Math.hypot(pts[i]! - pts[i - 2]!, pts[i + 1]! - pts[i - 1]!);
    for (let i = 2; i + 1 < pts.length; i += 2) {
      const seg = Math.hypot(pts[i]! - pts[i - 2]!, pts[i + 1]! - pts[i - 1]!), dt = len ? (seg / len) * (l.secs + l.stop) : 0;
      frames.push([t, t + dt, pts[i - 2]!, pts[i - 1]!, pts[i]!, pts[i + 1]!]);
      t += dt;
      linePts.push([pts[i]!, pts[i + 1]!, t]);
    }
  }
  H.play = { t: 0, total: t, on: false, last: 0, frames, stops, pts: linePts };
  H.mini = { map: nodes.zones[zone]!.map, box: nodes.zones[zone]!.box, tiles: new Map() };
  H.miniDrawn = null;
  // Open zoomed to the loop: its extent with a margin (in % of the map, the same scale both ways on screen).
  const xs: number[] = [], ys: number[] = [];
  for (const l of r.legs) for (let i = 0; i + 1 < l.line.length; i += 2) { xs.push(l.line[i]! / 100); ys.push(l.line[i + 1]! / 100); }
  if (xs.length) {
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const z = Math.max(1, Math.min(8, 100 / ((maxX - minX) * 1.25 + 2), 100 / ((maxY - minY) * 1.25 + 2)));
    H.fit = { z, x: (minX + maxX) / 2 - 50 / z, y: (minY + maxY) / 2 - 50 / z };
  } else H.fit = { z: 1, x: 0, y: 0 };
  H.follow.on = false;
  setView(H.fit);
  placeRider();
  renderHerbTable();
  showDrawer();
  $('#drawer').scrollTop = 0;
}
/** Chaikin's corner cutting, three times: each corner of a line (flat x, y pairs) becomes a gentle curve; the ends stay. */
/** Douglas-Peucker: the fewest points of a line (flat x, y pairs) that stay within tol of it. */
function simplify(line: number[], tol: number): number[] {
  const n = line.length / 2;
  if (n < 3) return line;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = line[2 * a]!, ay = line[2 * a + 1]!, dx = line[2 * b]! - ax, dy = line[2 * b + 1]! - ay, len = Math.hypot(dx, dy) || 1;
    let far = -1, farD = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((line[2 * i]! - ax) * dy - (line[2 * i + 1]! - ay) * dx) / len;
      if (d > farD) { farD = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return line.filter((_, i) => keep[i >> 1]);
}
function smooth(line: number[]): number[] {
  let pts = line;
  for (let pass = 0; pass < 3 && pts.length >= 6; pass++) {
    const out = [pts[0]!, pts[1]!];
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const [x0, y0, x1, y1] = [pts[i]!, pts[i + 1]!, pts[i + 2]!, pts[i + 3]!];
      out.push(Math.round(0.75 * x0 + 0.25 * x1), Math.round(0.75 * y0 + 0.25 * y1), Math.round(0.25 * x0 + 0.75 * x1), Math.round(0.25 * y0 + 0.75 * y1));
    }
    out.push(pts[pts.length - 2]!, pts[pts.length - 1]!);
    pts = out;
  }
  return pts;
}
const PICK = '<svg class="leaf" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6.2C5 3 9.6 2.2 13.4 3.4 10.7 3.6 8.4 4.5 6.6 6L13 12.4 11.6 13.8 5.2 7.4C4.2 8.6 3.6 9.6 3.2 10.9 2.4 9.4 2.1 7.7 2.5 6.2z"/></svg>';
const LEAF = '<svg class="leaf" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 2.5C7 2.5 3 5.5 3 10c0 1.2.4 2.3 1 3.1L2.6 14.5l.9.9 1.4-1.4c.8.6 1.9 1 3.1 1 4.5 0 6.5-4.5 5.5-12.5z"/><path d="M4.5 13.5C6.5 10 9 7.5 11.5 5.5" fill="none" stroke="#0e1a10" stroke-width="1.1" stroke-linecap="round"/></svg>';
const PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>';
const RESET = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M2.2 2.2v4h4z"/></svg>';
/** The lap plays at ten times real speed. */
const PLAYBACK = 10;
const PAUSE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h3v11H4zM9 2.5h3v11H9z"/></svg>';
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Where the rider is at the timeline's time: [the frame, x, y (0.01% of the map)]. */
function riderAt(): [number, number, number] {
  const p = H.play;
  let lo = 0, hi = p.frames.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (p.frames[m]![1] < p.t) lo = m + 1; else hi = m; }
  const [t0, t1, x0, y0, x1, y1] = p.frames[lo]!;
  const f = t1 > t0 ? Math.min(1, Math.max(0, (p.t - t0) / (t1 - t0))) : 0;
  return [lo, x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
}
const FOLLOW_YD = 900, GLIDE = 0.22; // the view over the rider is this wide, once it has glided there (seconds)
/** The view over the rider, `secs` after it last was (dragged away from it: only the rider moves). */
function followRider(secs: number): void {
  const w = H.follow;
  if (!w.on || !H.play.frames.length) return placeRider();
  const left = Math.exp(-secs / GLIDE), [, x, y] = riderAt(), z = w.to ? H.view.z * (w.to / H.view.z) ** (1 - left) : H.view.z;
  w.x *= left; w.y *= left;
  setView({ z, x: x / 100 + w.x - 50 / z, y: y / 100 + w.y - 50 / z });
}
/** Put the rider where it is at the timeline's time, facing the way it rides. */
function placeRider(): void {
  const p = H.play, rider = document.getElementById('rider'), map = document.getElementById('rmap');
  if (!rider || !map || !p.frames.length) return;
  const [lo, x, y] = riderAt();
  // Facing: toward the point about 8 screen pixels ahead along the path (around the lap's end if need be). A
  // single segment of the smoothed line can be a unit or two long, too short to give a true heading.
  const sx = (map.clientWidth * H.view.z) / 10000, sy = (map.clientHeight * H.view.z) / 10000;
  let ax = x, ay = y;
  for (let k = lo, n = 0; n < p.frames.length; k = (k + 1) % p.frames.length, n++) {
    const fr = p.frames[k]!;
    ax = fr[4]; ay = fr[5];
    if (Math.hypot((ax - x) * sx, (ay - y) * sy) >= 8) break;
  }
  const angle = Math.atan2((ay - y) * sy, (ax - x) * sx) * 180 / Math.PI;
  rider.style.left = `${x / 100}%`;
  rider.style.top = `${y / 100}%`;
  rider.style.transform = `rotate(${angle.toFixed(0)}deg) scale(${(1 / H.view.z).toFixed(4)})`;
  const scrub = document.getElementById('rscrub') as HTMLInputElement | null;
  if (scrub && document.activeElement !== scrub) scrub.value = String(Math.round((p.t / p.total) * 1000));
  const time = document.getElementById('rtime');
  // The time so far padded with figure spaces (as wide as a digit) to the total's length, so the label never changes width.
  if (time) { const total = clock(p.total); time.textContent = `${clock(p.t).padStart(total.length, '\u2007')} / ${total}`; }
  // The lap so far fades; the next stop is ringed.
  const done = document.getElementById('rdone');
  if (done) {
    let n = 0;
    while (n < p.pts.length && p.pts[n]![2] <= p.t) n++;
    done.setAttribute('points', [...p.pts.slice(0, n).map((q) => `${q[0]},${q[1]}`), `${Math.round(x)},${Math.round(y)}`].join(' '));
  }
  let s = p.stops.findIndex(([st]) => st > p.t);
  if (s < 0) s = 0;
  const site = p.stops[s]?.[1];
  document.querySelector('.rspot.next')?.classList.remove('next');
  if (site !== undefined) document.querySelector(`.rspot[data-si="${site}"]`)?.classList.add('next');
}
function tick(now: number): void {
  const p = H.play;
  if (!p.on || !document.getElementById('rider')) { p.on = false; return; }
  const secs = p.last ? (now - p.last) / 1000 : 0;
  p.t = Math.min(p.total, p.t + secs * PLAYBACK);
  p.last = now;
  followRider(secs);
  // One lap, then it stops at the end (play again starts over).
  if (p.t >= p.total) setPlaying(false);
  else requestAnimationFrame(tick);
}
function setPlaying(on: boolean): void {
  const p = H.play;
  p.on = on && p.total > 0;
  p.last = 0;
  if (p.on && p.t >= p.total) p.t = 0;
  if (p.on) {
    const { z, x, y } = H.view, [, rx, ry] = riderAt(), to = Math.min(MAX_ZOOM, Math.max((H.mini.box[3] - H.mini.box[1]) / FOLLOW_YD, H.fit.z * 1.5));
    H.follow = { on: true, to: z < to ? to : 0, x: x + 50 / z - rx / 100, y: y + 50 / z - ry / 100 };
  }
  const b = document.getElementById('rplay');
  if (b) { b.innerHTML = p.on ? PAUSE : PLAY; b.setAttribute('aria-label', p.on ? 'Pause' : 'Play'); }
  if (p.on) requestAnimationFrame(tick);
}

/* ---------- events ---------- */
// The route map: the wheel zooms around the pointer, dragging pans.
document.addEventListener('wheel', (e) => {
  const map = (e.target as Element | null)?.closest<HTMLElement>('#rmap');
  if (!map) return;
  e.preventDefault();
  const b = map.getBoundingClientRect();
  // A wheel notch (100 px, or 3 lines in Firefox) zooms about 1.4×; a trackpad's small steps add up to the same.
  const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
  zoomAt(Math.min(2, Math.max(0.5, Math.exp(-dy * 0.0037))), (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
}, { passive: false });
document.addEventListener('dblclick', (e) => {
  const map = (e.target as Element | null)?.closest<HTMLElement>('#rmap');
  if (!map || (e.target as Element).closest('.rzoom')) return;
  const b = map.getBoundingClientRect();
  zoomAt(2, (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
});
let drag: { id: number; x: number; y: number; vx: number; vy: number } | null = null;
document.addEventListener('pointerdown', (e) => {
  const map = (e.target as Element | null)?.closest<HTMLElement>('#rmap');
  if (!map || (e.target as Element).closest('.rzoom')) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: H.view.x, vy: H.view.y };
  map.setPointerCapture(e.pointerId);
  map.classList.add('dragging');
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const map = document.getElementById('rmap');
  if (!map) return;
  const b = map.getBoundingClientRect();
  if (H.follow.on) { // dragged away from the rider: the view stays where it's put
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    H.follow.on = false;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: H.view.x, vy: H.view.y };
  }
  setView({ z: H.view.z, x: drag.vx - ((e.clientX - drag.x) / b.width) * (100 / H.view.z), y: drag.vy - ((e.clientY - drag.y) / b.height) * (100 / H.view.z) });
});
const endDrag = (): void => { drag = null; document.getElementById('rmap')?.classList.remove('dragging'); };
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);
/* ---------- dungeons (beta): a run by a group of five, every drop rolled ---------- */
// A Boss Run (dungeon-runs.json): the quickest way through the bosses, killing the packs in the way; or a Full Clear: every
// mob. The group of five loots everything it kills. Every item is rolled with everyone on greed (and
// round robin for common items, coin split): each player ends up with a fifth of all of it, on average. Bind on
// pickup items count at the vendor (they can't be sold on the auction house).
const GROUP = 5;
const DEFAULT_GROUP_DPS = 1200; // about three damage dealers at 350 and a tank
// A run's time: fighting (each mob's health ÷ group DPS), walking from pack to pack (dungeons.json's route through its
// packs, on foot, plus a share for corridors and stairs, or a boss run's real way; a dungeon with no positions, an average
// gap a pack), looting
// every corpse, a greed roll for every uncommon-or-better drop, drinking (healer and casters, for a share of the
// fighting), and opening chests, ground loot and nodes. Real groups also wait, mark, buff, talk, die and, at lower levels,
// hit less hard, so all of it is stretched to how long a boss run takes groups on record (dungeon-times.json): the
// dungeon's pace.
const WALK_SPEED = 7; // yards a second: no mounts inside
const WALK_DETOUR = 1.3; // the route's straight lines, stretched for corridors, stairs and doors
const PACK_GAP = 25; // yards between packs where a dungeon has no positions
const MOBS_A_PACK = 3; // and how many mobs a pack, there
const LOOT_SECS_CORPSE = 1; // looting a corpse (five players loot at once)
const ROLL_SECS = 2; // a greed roll on an uncommon-or-better drop (mostly while the next pull goes on)
const DRINK_SHARE = 0.25; // seconds of drinking for each second of fighting (15 s a minute)
const OPEN_SECS = 3; // opening a chest or picking up loot on the ground, or gathering a node
const D = {
  data: null as DungeonsFile | null,
  runs: null as DungeonRuns | null,
  times: null as DungeonTimes | null,
  pools: null as DungeonPools | null,
  reals: null as RealsFile | null,
  rows: [] as DungeonRow[],
  sort: null as Sort | null,
  q: '',
  open: '',
  want: '',
  /** the open dungeon's loot pool: sorted by value or by how many drop a run, and its search */
  lootBy: 'value' as 'value' | 'chance',
  lootQ: '',
  /** the lists shown whole: the pools, the bosses */
  more: new Set<string>(),
  /** the dungeon those are for */
  panel: '',
};
interface DungeonBoss { id: number; n: number; perKill: number; best: [number, number] | null }
interface DungeonBox { name: string; kind: 'c' | 'g' | 'h' | 'o'; n: number; perOpen: number }
interface DungeonRow {
  name: string; lv: [number, number]; few: boolean; kills: number; secs: number;
  /** what a run kills: [npc, how many] */
  mobs: [number, number][];
  /** players in the run (Upper Blackrock Spire ten): the group's DPS grows with them, and each gets that share */
  group: number;
  /** the run's time by what it's spent on */
  time: { fight: number; walk: number; loot: number; drink: number; open: number };
  /** how many times longer groups take than those parts alone would (it's in them already), and the runs that's from */
  pace: number; recorded: number;
  /** copper a run for the whole group, by where it comes from (trash and bosses: their items; coin: every mob's) */
  trash: number; boss: number; coin: number; chest: number; ground: number; gather: number; real: number;
  perRun: number; perHour: number; bosses: DungeonBoss[]; boxes: DungeonBox[]; top: number[];
  /** runs an hour, and every drop of its bosses, and of its trash, combined: [item, units a run] */
  runs: number; pools: { boss: [number, number][]; trash: [number, number][] };
  /** seconds a kill (fighting, drinking, looting and rolling) and copper a kill, for the whole group */
  secsOf: (id: number) => number; goldOf: (id: number) => number;
}
/** A boss run, not a full clear. */
const bossRun = (): boolean => $<HTMLSelectElement>('#drun').value !== 'full';
const DUNGEON_SORT: Sort = ['perHour', -1];
const DUNGEON_ASC = new Set(['name', 'secs']);
const dungeonCols = (): Col[] => [
  { key: 'rk', label: '#', cls: 'col-rk', nosort: true },
  { key: 'name', label: 'Dungeon', l: true },
  { key: 'perHour', label: 'Gold / Hour' },
  { key: 'perRun', label: 'Gold / Run' },
  { key: 'secs', label: 'Run Time', cls: 'col-lap' },
  { key: 'boss', label: 'Bosses', cls: 'col-ah' }, // these four add up to Gold / Run
  { key: 'trash', label: 'Trash', cls: 'col-ah' },
  { key: 'coin', label: 'Coin', cls: 'col-ah' },
  { key: 'boxes', label: 'Chests &amp; Ground', cls: 'col-ah' },
  { key: 'top', label: 'Top Drops', l: true, cls: 'col-drops', nosort: true },
];
const dungeonOn = (): boolean => !$('#dungeons').hidden;
/** Everything a run drops from its bosses and from its trash: [item, units a run], from every mob's full loot table (its
 *  skins with them while they count). With a Minimum Drop Percent, only the drops each mob has at least that often. */
function runDrops(name: string, d: DungeonsFile[string], mobs: [number, number][]): { boss: Map<number, number>; trash: Map<number, number> } {
  const units = { boss: new Map<number, number>(), trash: new Map<number, number>() }, skins = S.builtSkin;
  const add = (to: Map<number, number>, item: number, u: number): void => void to.set(item, (to.get(item) ?? 0) + u);
  if (S.cut > 0 && S.allPools) {
    const boss = new Set(d.bosses);
    for (const [id, n] of mobs) {
      const p = S.allPools[id], to = boss.has(id) ? units.boss : units.trash;
      for (const list of [p?.l, skins ? p?.s : undefined]) for (const [item, chance, perKill, f] of list ?? []) if (!(f & 1) && perKill && chance >= S.cut) add(to, item, perKill * n);
    }
    return units;
  }
  const p = D.pools?.[name], bosses = bossRun();
  for (const k of ['boss', 'trash'] as const) for (const list of [p?.[k], skins ? p?.skins[k] : undefined]) for (const [item, all, some] of list ?? []) add(units[k], item, bosses ? some : all);
  return units;
}
/** Seconds on foot; a full clear walks at least as far as a boss run. */
const walkOf = (name: string, d: DungeonsFile[string], kills: number, run?: DungeonRuns[string]): number => (run?.walk ?? Math.max(D.runs?.[name]?.walk ?? 0, d.walk ? d.walk * WALK_DETOUR : Math.max(1, (d.packs ?? Math.ceil(kills / MOBS_A_PACK)) - 1) * PACK_GAP)) / WALK_SPEED;
/** Each dungeon's pace: how long its boss run takes groups on record over how long it takes on paper, and from how many
 *  runs. One without a record has the middle pace of the others. */
function dungeonPaces(data: DungeonsFile, hpOf: (id: number) => number): (name: string) => [number, number] {
  const paper = (name: string): number => {
    const d = data[name], run = D.runs?.[name];
    if (!d) return 0;
    const mobs = run?.mobs ?? d.mobs, kills = mobs.reduce((s, [, n]) => s + n, 0), fight = mobs.reduce((s, [id, n]) => s + n * hpOf(id), 0) / ((DEFAULT_GROUP_DPS * (d.group ?? GROUP)) / GROUP);
    const p = D.pools?.[name], rolls = [...(p?.boss ?? []), ...(p?.trash ?? [])].reduce((s, [item, , some]) => (['poor', 'common'].includes(itemRef(item).q) ? s : s + some), 0);
    const open = d.boxes.reduce((s, [, kind, , all], i) => (kind === 'c' || kind === 'g' ? s + (run?.boxes[i] ?? all) : s), 0);
    return fight * (1 + DRINK_SHARE) + walkOf(name, d, kills, run) + kills * LOOT_SECS_CORPSE + rolls * ROLL_SECS + open * OPEN_SECS;
  };
  const known = new Map<string, [number, number]>();
  for (const [minutes, runs, names] of D.times ?? []) { const secs = names.reduce((s, n) => s + paper(n), 0); if (secs > 0) for (const n of names) known.set(n, [(minutes * 60) / secs, runs]); }
  const all = [...known.values()].map(([p]) => p).sort((a, b) => a - b), usual = all[all.length >> 1] ?? 1;
  return (name) => known.get(name) ?? [usual, 0];
}
/** Each dungeon's run at this house and the settings: what it's worth to one of the five, and how long it takes. */
function computeDungeons(): void {
  if (!D.data) return;
  const rowOf = new Map(S.mobRows.map((r) => [r.id, r])), paceOf = dungeonPaces(D.data, (id) => rowOf.get(id)?.hp ?? 0);
  const boxesOn = $<HTMLSelectElement>('#dboxes').value !== '0', gatherOn = $<HTMLSelectElement>('#dgather').value;
  // A Real is worth its share of the crate it helps buy; every player gets their own.
  const realV = $<HTMLSelectElement>('#dreals').value === '1' && D.reals ? D.reals.items.reduce((v, [item, u]) => v + u * unitValue(item), 0) / D.reals.cost : 0;
  D.rows = Object.entries(D.data).map(([name, d]): DungeonRow => {
    const group = d.group ?? GROUP, gdps = (S.gdps * group) / GROUP, [pace, recorded] = paceOf(name);
    let secs = 0, trash = 0, boss = 0, coin = 0, chest = 0, ground = 0, gather = 0, kills = 0, fight = 0, rolls = 0, real = 0;
    const run = bossRun() ? D.runs?.[name] : undefined, mobs = run?.mobs ?? d.mobs;
    const bosses: DungeonBoss[] = [], drops = new Map<number, number>(), units = runDrops(name, d, mobs);
    const listed = new Set(d.bosses), daily = new Set(d.reals), killed = { boss: 0, trash: 0 }, rolled = { boss: 0, trash: 0 };
    const realOf = (id: number): number => (daily.has(id) ? realV * group : 0);
    for (const [id, n] of mobs) {
      const r = rowOf.get(id);
      if (!r) continue;
      kills += n;
      fight += n * (r.hp / gdps);
      const perKill = r.per100 / 100;
      const isBoss = listed.has(id);
      killed[isBoss ? 'boss' : 'trash'] += n;
      // Its coin (split evenly) apart from its items (rolled for).
      const c = Math.min(perKill, r.m[8] ?? 0);
      coin += c * n;
      if (isBoss) boss += (perKill - c) * n; else trash += (perKill - c) * n;
      let best: [number, number] | null = null, bestV = 0;
      for (const [item, pct, perKill2, f] of r.notable) {
        if (f & 1 || pct < S.cut) continue;
        const v = perKill2 * unitValue(item);
        if (v > bestV) { bestV = v; best = [item, pct]; }
      }
      const r1 = realOf(id);
      real += r1 * n;
      if (isBoss) bosses.push({ id, n, perKill: perKill + r1, best });
    }
    for (const k of ['boss', 'trash'] as const) for (const [item, u] of units[k]) {
      drops.set(item, (drops.get(item) ?? 0) + u * unitValue(item));
      const q = itemRef(item).q;
      if (q !== 'poor' && q !== 'common') { rolls += u; rolled[k] += u; }
    }
    const boxes: DungeonBox[] = [];
    d.boxes.forEach(([bname, kind, , all, loot], i) => {
      const n = run?.boxes[i] ?? all;
      if (!n) return;
      const on = kind === 'c' || kind === 'g' ? boxesOn : gatherOn.includes(kind);
      const perOpen = loot.reduce((v, [item, u]) => v + u * unitValue(item), 0);
      boxes.push({ name: bname, kind, n, perOpen });
      if (!on) return;
      secs += n * OPEN_SECS;
      const v = perOpen * n;
      if (kind === 'c') chest += v; else if (kind === 'g') ground += v; else gather += v;
      for (const [item, u] of loot) drops.set(item, (drops.get(item) ?? 0) + u * unitValue(item) * n);
    });
    // (secs so far: chests, ground loot and nodes, added above.)
    const time = { fight: fight * pace, walk: walkOf(name, d, kills, run) * pace, loot: (kills * LOOT_SECS_CORPSE + rolls * ROLL_SECS) * pace, drink: fight * DRINK_SHARE * pace, open: secs * pace };
    secs = time.fight + time.walk + time.loot + time.drink + time.open;
    const perRun = trash + boss + coin + chest + ground + gather + real;
    // At most 5 instances an hour; a run that takes longer gets fewer.
    const runs = secs > 0 ? Math.min(RESETS_PER_HOUR, 3600 / secs) : 0;
    return {
      name, lv: d.lv, few: !!d.few, mobs, kills, secs, group, time, pace, recorded, trash, boss, coin, chest, ground, gather, real, perRun, perHour: (runs * perRun) / group,
      bosses: bosses.sort((a, b) => b.perKill * b.n - a.perKill * a.n), boxes: boxes.sort((a, b) => b.perOpen * b.n - a.perOpen * a.n),
      top: [...drops].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([item]) => item),
      runs, pools: { boss: [...units.boss], trash: [...units.trash] },
      secsOf: (id) => { const k = listed.has(id) ? 'boss' : 'trash'; return (((rowOf.get(id)?.hp ?? 0) / gdps) * (1 + DRINK_SHARE) + LOOT_SECS_CORPSE + (killed[k] ? (rolled[k] / killed[k]) * ROLL_SECS : 0)) * pace; },
      goldOf: (id) => (rowOf.get(id)?.per100 ?? 0) / 100 + realOf(id),
    };
  }).filter((r) => r.kills > 0);
}
async function renderDungeons(): Promise<void> {
  if (!S.data) return;
  D.data ??= await get<DungeonsFile>('data/dungeons.json').catch((): DungeonsFile => ({}));
  D.runs ??= await get<DungeonRuns>('data/dungeon-runs.json').catch((): DungeonRuns => ({}));
  D.times ??= await get<DungeonTimes>('data/dungeon-times.json').catch((): DungeonTimes => []);
  D.pools ??= await get<DungeonPools>('data/dungeon-pools.json').catch((): DungeonPools => ({}));
  D.reals ??= await get<RealsFile>('data/reals.json').catch(() => null);
  computeDungeons();
  renderDungeonTable();
  if (D.want) { const want = D.want; D.want = ''; const row = D.rows.find((r) => slug(r.name) === want); if (row) openDungeon(row.name); }
  else if (D.open) openDungeon(D.open);
}
function renderDungeonTable(): void {
  const [skey, sdir] = D.sort ?? DUNGEON_SORT;
  $('#dgrid thead').innerHTML = head(dungeonCols(), skey, sdir, 'dsort');
  $('#dhint').textContent = `${bossRun() ? 'A boss run by a group of five: the quickest way through the bosses, with only the packs in the way killed' : 'A full clear by a group of five: every mob, boss, chest and bit of ground loot'}, and every drop rolled with everyone on greed, so you get a fifth of it all. Up to ${RESETS_PER_HOUR} instances an hour.${$<HTMLSelectElement>('#dreals').value === '1' ? ' Undermine Reals included: the first run of the day.' : ''}`;
  const picked = (r: DungeonRow): number => r.chest + r.ground + r.gather;
  const val = (r: DungeonRow): number => (skey === 'perRun' ? r.perRun : skey === 'secs' ? r.secs : skey === 'boss' ? r.boss : skey === 'trash' ? r.trash : skey === 'coin' ? r.coin : skey === 'boxes' ? picked(r) : r.perHour);
  const q = norm(D.q);
  const rows = D.rows.filter((r) => !q || norm(r.name).includes(q) || r.top.some((id) => norm(itemName(id)).includes(q)))
    .sort((x, y) => (skey === 'name' ? sdir * x.name.localeCompare(y.name) : sdir * (val(x) - val(y))) || y.perHour - x.perHour);
  const share = (c: number, g: number): string => (c ? money(c / g) : '<span class="flat">—</span>');
  $('#dgrid tbody').innerHTML = !rows.length ? '<tr><td class="empty" colspan="10">No dungeon matches. Try another search.</td></tr>' : rows.map((r, i) => `<tr data-dungeon="${esc(r.name)}">
      <td class="rk col-rk">${i + 1}</td>
      <td class="item mob"><b>${esc(r.name)}</b><small>${r.lv[1] ? `level ${r.lv[0] === r.lv[1] ? r.lv[0] : `${r.lv[0]}–${r.lv[1]}`}` : ''}</small></td>
      <td class="gold big">${money(r.perHour, true)}</td>
      <td>${share(r.perRun, r.group)}</td>
      <td class="col-lap">${durText(r.secs)}</td>
      <td class="col-ah">${share(r.boss, r.group)}</td>
      <td class="col-ah">${share(r.trash, r.group)}</td>
      <td class="col-ah">${share(r.coin, r.group)}</td>
      <td class="col-ah">${share(picked(r), r.group)}</td>
      <td class="col-drops l"><div class="chips-ic">${r.top.map((id) => `<span class="ic-q q-${itemRef(id).q}" title="${esc(itemName(id))}">${icon(id, 28)}</span>`).join('')}</div></td></tr>`).join('');
}
const POOL_ROWS = 60, BOSS_ROWS = 8;
/** The row under a list that's been cut short: shows the others, or folds them away again. */
const moreRow = (key: string, count: number, what: string, gold = ''): string => (count > 0
  ? `<button class="lr total unfold" data-more="${key}"><span class="li">${D.more.has(key) ? 'Show fewer' : `Show ${fmtInt(count)} more ${what}`}</span>${gold && !D.more.has(key) ? `<span></span><span></span><span class="gold">${gold}</span>` : ''}</button>` : '');
/** Every drop of a dungeon's bosses (or its trash) combined, laid out like a mob's loot table: how many drop a run, how many sell a day,
 *  and your share of its gold an hour (a greed roll in five: a fifth of it). */
function dungeonPool(r: DungeonRow, which: 'boss' | 'trash'): string {
  const all = r.pools[which].map(([id, u]) => ({ id, u, v: u * unitValue(id) })).filter((x) => itemMatches(x.id, D.lootQ))
    .sort((a, b) => (D.lootBy === 'chance' ? b.u - a.u : b.v - a.v) || b.v - a.v);
  // The likeliest or most valuable ones, and what the others add up to.
  const rows = D.more.has(which) ? all : all.slice(0, POOL_ROWS), rest = all.slice(POOL_ROWS).reduce((v, x) => v + x.v, 0);
  return `<div class="loot"><div class="lh"><span>Item</span><span>A Run</span><span>Sells / Day</span><span>Gold / Hour</span></div>${rows.map((x) => {
    const ref = itemRef(x.id);
    return `<div class="lr${x.v < 1 ? ' dim' : ''}" data-item="${x.id}">
      <span class="li">${icon(x.id, 22)}<b class="q-${ref.q}">${esc(itemName(x.id))}</b></span>
      <span>${x.u >= 10 ? fmtInt(x.u) : x.u >= 1 ? x.u.toFixed(1) : x.u >= 0.01 ? x.u.toFixed(2) : '<0.01'}</span>
      <span>${ref.sold ? fmtInt(ref.sold) : '<span class="flat">—</span>'}</span>
      <span class="gold">${x.v >= 1 ? money((x.v * r.runs) / r.group) : '<span class="flat">—</span>'}${ref.sold || !x.v ? '' : `<small>${S.items[x.id]?.[4] ? 'vendor' : 'no vendor price'}</small>`}</span></div>`;
  }).join('') || '<div class="lr sub"><span>No item matches.</span></div>'}${moreRow(which, all.length - POOL_ROWS, 'items', money((rest * r.runs) / r.group))}</div>`;
}
/** What each of a dungeon's bosses is worth, the best first. */
function bossList(r: DungeonRow): string {
  const share = (c: number): string => money(c / r.group);
  return r.bosses.length ? `<div class="loot"><div class="lh dung boss"><span>Boss</span><span title="What this boss is worth to each player a run, on average: its coin split, its items rolled for. A rare or summoned boss counts for as many runs as have it">Avg Gold</span><span title="The boss's most valuable drop, and your chance of winning it a run (its drop chance, shared by the group's greed rolls)">Best Drop</span></div>
      ${(D.more.has('bosses') ? r.bosses : r.bosses.slice(0, BOSS_ROWS)).map((b) => { const m = S.mobById.get(b.id); return `<div class="lr dung boss" data-mob="${b.id}"><span class="li"><b>${esc(m ? mobName(m) : String(b.id))}</b>${b.n < 0.95 ? ` <small class="flat">${pct(b.n * 100)} of runs</small>` : ''}</span><span class="gold">${share(b.perKill * b.n)}</span><span>${b.best ? `<span class="ic-q q-${itemRef(b.best[0]).q}" title="${esc(itemName(b.best[0]))}">${icon(b.best[0], 20)}</span> <b class="q-${itemRef(b.best[0]).q}">${esc(itemName(b.best[0]))}</b><small>${pct((b.best[1] * b.n) / r.group)} a run</small>` : '<span class="flat">—</span>'}</span></div>`; }).join('')}${moreRow('bosses', r.bosses.length - BOSS_ROWS, 'bosses')}</div>` : '<p class="d-note">No bosses known here yet.</p>';
}
function renderPools(r: DungeonRow): void {
  $('#dbosses').innerHTML = bossList(r);
  $('#dloot-boss').innerHTML = dungeonPool(r, 'boss');
  $('#dloot-trash').innerHTML = dungeonPool(r, 'trash');
}
/** A run's route on the dungeon's map, and its pulls in order (or every mob, on a full clear): in its panel. */
async function drawRoute(r: DungeonRow): Promise<void> {
  const file = D.runs?.[r.name]?.map, room = document.getElementById('droute');
  if (!file || !room) return;
  const [m, { showDungeonMap, pullColor, clock }] = await Promise.all([get<DungeonMap>(`data/dungeon-maps/${file}.json`), import('./dungeon-map.js')]);
  if (!room.isConnected) return; // another panel by now
  const full = !bossRun(), listed = new Set(D.data?.[r.name]?.bosses), share = (c: number): string => money(c / r.group);
  const nameOf = (id: number): string => { const x = S.mobById.get(id); return x ? mobName(x) : ''; };
  const names = (ids: number[]): string => { const all = [...new Set(ids.map(nameOf).filter(Boolean))]; return all.length > 2 ? `${all.slice(0, 2).join(', ')} or other` : all.join(' or '); };
  const dots = (spots: DungeonSpot[]): Dot[] => spots.map(([x, y, z, who]) => ({ at: [x, y, z], boss: who.some(([id, n]) => listed.has(id) && n >= 0.5), name: names(who.map(([id]) => id)) }));
  // Who's there, but for the boss: "3 Ghoul, 2 Skeleton or Zombie".
  const words = (spots: DungeonSpot[], boss?: number): string => {
    const kinds = new Map<string, number>();
    for (const [, , , who] of spots) { const rest = who.filter(([id]) => id !== boss), text = names(rest.map(([id]) => id)); if (text) kinds.set(text, (kinds.get(text) ?? 0) + 1); }
    return [...kinds].sort((a, b) => b[1] - a[1]).map(([text, n]) => `${n > 1 ? `${n} ` : ''}${text}`).join(', ');
  };
  const sum = (spots: DungeonSpot[], of: (id: number) => number): number => spots.reduce((t, [, , , who]) => t + who.reduce((v, [id, n]) => v + n * of(id), 0), 0);
  const pulls = m.pulls.map((p): MapPull => ({ at: p.at, boss: p.boss ? nameOf(p.boss) : '', dots: dots(p.spots), text: words(p.spots, p.boss), gold: sum(p.spots, r.goldOf), secs: sum(p.spots, r.secsOf) }));
  // Quests done at a boss are told in its row; the others are stops of their own.
  const at = m.quests.map(([, where]) => m.pulls.findIndex((p) => p.boss && p.spots.some((s) => Math.hypot(s[0] - where[0], s[1] - where[1]) < 2)));
  const stops = m.quests.flatMap(([i, where, name, quests], k) => (at[k]! < 0 ? [{ at: i, where, name, quests: quests.join(', ') }] : []));
  const questsOf = (i: number): string => m.quests.filter((_, k) => at[k] === i).flatMap((q) => q[3]).join(', ');
  const row = (mark: string, title: string, text: string, gold: number, secs: number, attrs = ''): string => `<li ${attrs}><button${attrs ? '' : ' disabled'}>${mark}<span class="w">${title ? `<b>${esc(title)}</b>` : ''}${text ? `<span>${text}</span>` : ''}</span><span class="v">${gold >= 1 ? share(gold) : ''}${secs >= 1 ? `<small>${clock(secs)}</small>` : ''}</span></button></li>`;
  const rows = full
    ? r.mobs.map(([id, n]): [number, string] => [r.goldOf(id) * n + (listed.has(id) ? 1e12 : 0), row('', listed.has(id) ? nameOf(id) : '', listed.has(id) ? (n < 0.95 ? `${pct(n * 100)} of runs` : '') : `${n >= 1.5 ? `${fmtInt(n)} ` : ''}${esc(nameOf(id))}`, r.goldOf(id) * n, r.secsOf(id) * n)]).sort((a, b) => b[0] - a[0])
    : [...pulls.map((p, i): [number, string] => [p.at + i / 1e4, row(`<span class="n" style="background:${pullColor(i)}">${i + 1}</span>`, p.boss, esc(p.text) + (questsOf(i) ? `<i>! ${esc(questsOf(i))}</i>` : ''), p.gold, p.secs, `data-pull="${i}"${p.boss ? ' class="b"' : ''}`)]),
      ...stops.map((s): [number, string] => [s.at - 0.5, row('<span class="n q">!</span>', s.name, esc(s.quests), 0, 0)])].sort((a, b) => a[0] - b[0]);
  const spent = full ? 0 : pulls.reduce((t, p) => t + p.secs, 0), got = full ? r.mobs.reduce((t, [id, n]) => t + r.goldOf(id) * n, 0) : pulls.reduce((t, p) => t + p.gold, 0);
  const other = r.perRun - got, otherSecs = full ? r.time.open : r.secs - r.time.walk - spent;
  if (other >= 1) rows.push([0, row(full ? '' : '<span></span>', '', full || !m.also.length ? 'Chests and crates' : 'Chests, crates and mobs with no known spot', other, otherSecs)]);
  const list = document.createElement('ol');
  list.className = `dm-list${full ? ' all' : ''}`;
  list.innerHTML = rows.map(([, h]) => h).join('');
  const box = document.createElement('div');
  box.className = `dm${full ? ' all' : ''}`;
  room.replaceChildren(box, list);
  const line = (i: number): HTMLElement | null => list.querySelector(`[data-pull="${i}"]`);
  const bring = (i: number, smooth: boolean): void => { const li = line(i); if (li && list.scrollHeight > list.clientHeight + 4) list.scrollTo({ top: li.offsetTop - list.clientHeight / 3, behavior: smooth ? 'smooth' : 'instant' }); };
  let next = -1;
  const map = showDungeonMap(box, {
    size: m.size, picture: `data/dungeon-maps/${file}.webp`, parts: (m.parts ?? [0]).map((from, i) => ({ from, picture: `data/dungeon-maps/${file}${m.parts ? `.${i + 1}` : ''}.webp` })), way: m.way, pace: r.pace, walked: m.walked.map((y) => (y / WALK_SPEED) * r.pace), pulls, stops, money: share,
    left: m.left.map((l) => ({ dots: dots(l.spots), text: words(l.spots) })), floors: () => get<DungeonFloors>(`data/dungeon-maps/${file}.floors.json`),
  }, {
    time: (done, now, playing) => {
      const i = pulls.findIndex((_, k) => !done(k));
      pulls.forEach((_, k) => line(k)?.classList.toggle('done', now > 0 && done(k)));
      if (i !== next && now > 0) bring(i, playing);
      next = i;
    },
    point: (i) => { for (const li of list.children) li.classList.toggle('on', i >= 0 && li === line(i)); },
    pick: (i) => bring(i, true),
  });
  map.full(full);
  list.addEventListener('click', (e) => { const li = (e.target as Element).closest<HTMLElement>('[data-pull]'); if (li) map.go(Number(li.dataset.pull)); });
  list.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') map.point(Number((e.target as Element).closest<HTMLElement>('[data-pull]')?.dataset.pull ?? -1)); });
  list.addEventListener('pointerleave', () => map.point(-1));
}
/** A dungeon's panel: your share of a run, where it comes from, its bosses, its whole loot pool and its chests. */
function openDungeon(name: string): void {
  const r = D.rows.find((x) => x.name === name);
  if (!r) return;
  S.mob = 0; S.item = 0; S.back = null; H.open = '';
  if (D.panel !== name) { D.more.clear(); D.panel = name; }
  D.open = name;
  const share = (c: number): string => money(c / r.group);
  const parts: [string, number, string][] = [['Trash items', r.trash, '#8a94a6'], ['Boss items', r.boss, '#e9b949'], ['Coin', r.coin, '#c9a227'], ['Chests & crates', r.chest, '#7aa2f7'], ['Ground loot', r.ground, '#9ece6a'], ['Gathering', r.gather, '#bb9af7'], ['Undermine Reals', r.real, '#2ac3a2']];
  const shown = parts.filter(([, v]) => v > 0);
  const kindName = { c: 'Chest', g: 'Ground', h: 'Herb', o: 'Ore' } as const;
  const list = (title: string, kinds: string, empty: string): string => {
    const boxes = r.boxes.filter((b) => kinds.includes(b.kind) && b.perOpen > 0);
    return `<h3 class="d-h">${title}</h3>${boxes.length ? `<div class="loot"><div class="lh dung"><span>${kinds.length > 1 ? 'Node' : 'Name'}</span><span>How Many</span><span>Gold Each</span></div>
      ${boxes.slice(0, 8).map((b) => `<div class="lr dung"><span class="li"><b>${esc(b.name)}</b>${kinds.length > 1 ? ` <small class="flat">${kindName[b.kind]}</small>` : ''}</span><span>${+b.n.toFixed(1)}</span><span class="gold">${share(b.perOpen)}</span></div>`).join('')}</div>` : `<p class="d-note">${empty}</p>`}`;
  };
  $('#drawer').innerHTML = `
    <button class="close" id="close" aria-label="Close">✕</button>
    <div class="d-head"><div><div class="d-name">${esc(r.name)}</div><div class="d-sub">${r.group}-player dungeon${r.lv[1] ? ` · level ${r.lv[0] === r.lv[1] ? r.lv[0] : `${r.lv[0]}–${r.lv[1]}`}` : ''} · ${fmtInt(r.kills)} kills</div></div></div>
    <div class="seg drun" role="group" aria-label="Run"><button data-drun="boss" aria-pressed="${bossRun()}">Boss Run</button><button data-drun="full" aria-pressed="${!bossRun()}">Full Clear</button></div>
    <div class="d-prices">
      <div class="d-price"><span>${money(r.perHour)}</span><span class="d-chg flat">gold per hour</span><span></span></div>
      <div class="d-price"><span>${share(r.perRun)}</span><span class="d-chg flat">gold per run</span><span></span></div>
      <div class="d-price"><span>${durText(r.secs)}</span><span class="d-chg flat">per run</span><span></span></div>
    </div>
    ${D.runs?.[r.name]?.map ? `<h3 class="d-h">${bossRun() ? 'Route' : 'Map'}</h3>\n    <div class="droute" id="droute"></div>` : ''}
    <h3 class="d-h">Where the gold comes from</h3>
    <div class="dbar">${shown.map(([, v, c]) => `<i style="width:${(v / r.perRun) * 100}%;background:${c}"></i>`).join('')}</div>
    <div class="dkey">${shown.map(([n, v, c]) => `<span><b style="color:${c}">●</b> ${n} ${share(v)}</span>`).join('')}</div>
    <h3 class="d-h">Boss value</h3>
    <div id="dbosses">${bossList(r)}</div>
    <h3 class="d-h">Boss pool <span class="tools">
      <input id="dloot-q" type="search" placeholder="Filter items…" value="${esc(D.lootQ)}">
      <span class="seg"><button data-dlootby="value" aria-pressed="${D.lootBy === 'value'}">By value</button><button data-dlootby="chance" aria-pressed="${D.lootBy === 'chance'}">By chance</button></span>
    </span></h3>
    <div id="dloot-boss">${dungeonPool(r, 'boss')}</div>
    <h3 class="d-h">Trash pool</h3>
    <div id="dloot-trash">${dungeonPool(r, 'trash')}</div>
    ${list('Chests &amp; crates', 'c', r.few ? 'Not known for Forever\'s new dungeons yet.' : 'No chests or crates known here.')}
    ${r.boxes.some((b) => b.kind === 'h' || b.kind === 'o') ? list('Herb &amp; ore nodes', 'ho', '') : ''}
    <p class="d-note">${bossRun() ? 'A boss run' : 'A full clear'} by ${r.group} players at ${fmtInt((S.gdps * r.group) / GROUP)} group DPS, at the pace of ${r.recorded ? `${fmtInt(r.recorded)} recorded run${r.recorded === 1 ? '' : 's'}${r.recorded >= 20 ? ' (their quicker quarter)' : ''}` : 'recorded runs elsewhere'}, waits and all: ${durText(r.time.fight)} fighting, ${durText(r.time.walk)} walking${!bossRun() && D.data?.[r.name]?.packs ? ` between packs (${fmtInt(D.data[r.name]!.packs!)} of them)` : ''}, ${durText(r.time.loot)} looting and rolling, ${durText(r.time.drink)} drinking${r.time.open >= 1 ? `, and ${durText(r.time.open)} opening chests and picking up loot` : ''}. Every drop is rolled with everyone on greed (common items go round robin, coin is split), so you get ${r.group === 5 ? 'a fifth' : `a ${r.group}th`} of all of it; bind-on-pickup items count at their vendor price. Up to ${RESETS_PER_HOUR} instances an hour. Click a boss for its whole loot table.</p>`;
  showDrawer();
  $('#drawer').classList.toggle('wide', !!D.runs?.[r.name]?.map);
  void drawRoute(r);
  sync();
}
/** Beta mode (?beta=1, remembered per browser): the Dungeons, Herbing and Mining tabs show. Everyone else gets Grinding. */
const BETA = document.documentElement.classList.contains('beta');
function setMode(mode: string): void {
  const tab: 'grind' | Gather | 'dung' = !BETA ? 'grind' : mode === 'herb' || mode === 'mine' || mode === 'dung' ? mode : 'grind';
  const gather = tab === 'herb' || tab === 'mine';
  document.documentElement.classList.toggle('mode-herb', gather);
  document.documentElement.classList.toggle('mode-dung', tab === 'dung');
  $('#board').hidden = tab !== 'grind';
  $('#herbs').hidden = !gather;
  $('#dungeons').hidden = tab !== 'dung';
  if (tab === 'dung') void renderDungeons();
  for (const b of document.querySelectorAll<HTMLElement>('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === tab));
  try { localStorage.setItem('ff:mode', tab); } catch { /* not remembered */ }
  if (gather && tab !== H.kind) {
    // The other tab's loops: its own settings, data, sort and search.
    H.kind = tab;
    H.rows = []; H.sort = null; H.q = ''; H.run++;
    $<HTMLInputElement>('#hq').value = '';
    loadSettings(tab);
    $('#hgrid thead').innerHTML = head(herbCols(), ...HERB_SORT, 'hsort');
    $('#hgrid tbody').innerHTML = H.skeleton.repeat(HERB_ZONES);
  }
  if (gather && !H.rows.length) void renderHerbs();
  sync();
}

document.addEventListener('click', (e) => {
  const target = e.target as Element | null;
  const mode = target?.closest<HTMLElement>('[data-mode]');
  if (mode) { setMode(mode.dataset.mode ?? 'grind'); return; }
  const drun = target?.closest<HTMLElement>('[data-drun]')?.dataset.drun;
  if (drun) { $<HTMLSelectElement>('#drun').value = drun; save(); void renderDungeons(); return; }
  const dungeon = target?.closest<HTMLElement>('[data-dungeon]');
  if (dungeon) { openDungeon(dungeon.dataset.dungeon!); return; }
  const dsort = target?.closest<HTMLElement>('[data-dsort]')?.dataset.dsort;
  if (dsort) { const cur = D.sort ?? DUNGEON_SORT; D.sort = cur[0] === dsort ? [dsort, -cur[1]] : [dsort, DUNGEON_ASC.has(dsort) ? 1 : -1]; renderDungeonTable(); return; }
  const route = target?.closest<HTMLElement>('[data-route]');
  if (route) { void openRoute(route.dataset.route!); return; }
  if (target?.closest('#rplay')) { setPlaying(!H.play.on); return; }
  if (target?.closest('#rreset')) { setPlaying(false); H.play.t = 0; H.follow.on = false; setView(H.fit); return; }
  const zoom = target?.closest<HTMLElement>('[data-zoom]')?.dataset.zoom;
  if (zoom) { zoomAt(zoom === 'in' ? 2 : 0.5); return; }
  const t = target?.closest<HTMLElement>('[data-item],[data-mob],[data-mfilter],[data-unmfilter],[data-sort],[data-hsort],[data-region],[data-faction],[data-lootby],[data-dlootby],[data-more],[data-mapzone],#add,#clear,#more,#close,#scrim,#back');
  // The Settings popover: its button toggles it; a click anywhere else closes it.
  for (const id of ['settings', 'hsettings', 'dsettings']) {
    const pop = $(`#${id}`);
    if (target?.closest(`#${id}-btn`)) { setSettings(pop.hidden, id); return; }
    if (!pop.hidden && !target?.closest(`#${id}`)) setSettings(false, id);
  }
  if (S.menu && !target?.closest('#menu, #add')) {
    S.menu = false;
    renderFilters();
  }
  if (!t) return;
  const d = t.dataset;
  if (t.id === 'close' || t.id === 'scrim') { H.open = ''; H.play.on = false; return closeItem(); }
  if (t.id === 'back' && S.back) {
    const from = S.back;
    S.back = from.up ?? null;
    if (from.dungeon !== undefined) { openDungeon(from.dungeon); $('#drawer').scrollTop = from.scroll; return; }
    return void (from.route !== undefined ? openRoute(from.route) : openMob(from.mob ?? 0)).then(() => { $('#drawer').scrollTop = from.scroll; });
  }
  if (t.id === 'more') { S.limit += PAGE; return renderTable(); }
  if (t.id === 'add') { S.menu = !S.menu; return renderFilters(); }
  if (t.id === 'clear') { S.mfilters = new Set([...S.mfilters].filter((id) => MOB_FILTERS[id]?.quiet)); return refilter(); }
  if (d.mapzone) {
    S.mapZone = d.mapzone;
    const id = S.mob;
    return void pool(id).then((p) => p.m && renderSpawnMap(id, p.m));
  }
  if (d.more) { if (!D.more.delete(d.more)) D.more.add(d.more); const r = D.rows.find((x) => x.name === D.open); if (r) renderPools(r); return; }
  if (d.dlootby) { D.lootBy = d.dlootby === 'chance' ? 'chance' : 'value'; const r = D.rows.find((x) => x.name === D.open); if (r) { renderPools(r); for (const x of document.querySelectorAll<HTMLElement>('[data-dlootby]')) x.setAttribute('aria-pressed', String(x.dataset.dlootby === D.lootBy)); } return; }
  if (d.lootby) { S.loot.by = d.lootby === 'chance' ? 'chance' : 'value'; return void refreshLoot(); }
  if (d.mfilter) { toggle(S.mfilters, d.mfilter); return refilter(); }
  if (d.unmfilter) { S.mfilters.delete(d.unmfilter); return refilter(); }
  if (d.mob) {
    // A boss opened from a dungeon's panel: remember the dungeon, so the mob panel can go back to it.
    S.back = D.open && !S.mob && !S.item ? { dungeon: D.open, scroll: $('#drawer').scrollTop } : null;
    return void openMob(+d.mob);
  }
  if (d.item) {
    // Opened from a mob's loot table or a loop's herbs: remember which, so the item panel can go back to it.
    const scroll = $('#drawer').scrollTop;
    S.back = S.mob ? { mob: S.mob, scroll, up: S.back } : H.open ? { route: H.open, scroll } : D.open ? { dungeon: D.open, scroll } : null;
    return openItem(+d.item);
  }
  if (d.region) return switchHouse({ region: d.region });
  if (d.faction) return switchHouse({ faction: d.faction as Meta['houses'][number]['faction'] });
  if (d.hsort) {
    const k = d.hsort, cur = H.sort ?? HERB_SORT;
    H.sort = cur[0] === k ? [k, -cur[1]] : [k, HERB_ASC.has(k) ? 1 : -1];
    return renderHerbTable();
  }
  if (d.sort) {
    const k = d.sort;
    const cur = S.msort ?? MOB_SORT;
    S.msort = cur[0] === k ? [k, -cur[1]] : [k, k === 'name' || k === 'place' || k === 'respawn' ? 1 : -1];
    renderTable();
  }
});
document.addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  if (t.id === 'hspeed' || t.id === 'hfall' || t.id === 'hskill' || t.id === 'hglove' || t.id === 'hbounty') { void renderHerbs().then(() => { if (H.open) void openRoute(H.open); }); return; }
  if (t.id === 'ruleset') switchHouse({ ruleset: t.value });
  if (t.id === 'drun' || t.id === 'dboxes' || t.id === 'dgather' || t.id === 'dreals') { save(); void renderDungeons(); return; }
  if (t.id === 'travel' && TRAVELS.includes(+t.value)) {
    S.travel = +t.value;
    buildMobRows();
    renderTable();
    if (S.mob) void openMob(S.mob, false);
    save();
  }
  if ((t.id === 'hops' || t.id === 'hhops') && LAYER_HOPS.includes(+t.value)) {
    // One setting, shown in both Grinding's and the gathering tabs' settings.
    S.hops = +t.value;
    $<HTMLSelectElement>(t.id === 'hops' ? '#hhops' : '#hops').value = t.value;
    if (H.rows.length || H.open) void renderHerbs().then(() => { if (H.open) void openRoute(H.open); });
    buildMobRows();
    renderTable();
    if (S.mob) void openMob(S.mob, false);
    save();
  }
  if (t.id === 'lang' && isLang(t.value)) {
    S.lang = t.value;
    save();
    void loadLang(S.lang).then(renderAll);
  }
});
let typing = 0, lootTyping = 0, cutTyping = 0, dpsTyping = 0;
/** A cutoff the user typed: a percentage from 0 to 100 (anything else means no cutoff). */
const cutOf = (x: number): number => (Number.isFinite(x) && x > 0 ? Math.min(100, x) : 0);
/** Apply a new cutoff everywhere: mob values (after loading every loot table) and an open drawer. */
function setCut(c: number): void {
  if (c === S.cut) return;
  S.cut = c;
  for (const id of ['#cut', '#dcut']) { const el = $<HTMLInputElement>(id); if (document.activeElement !== el) el.value = c ? String(c) : ''; }
  save();
  if (!S.meta || !S.data) return;
  buildMobRows();
  renderTable();
  if (S.mob) void refreshLoot();
  if (c > 0 && !S.allPools)
    void loadAllPools().then(() => { buildMobRows(); renderTable(); if (S.mob) void openMob(S.mob, false); }, () => {
      $('#hint').innerHTML += ' <b>Couldn\'t load the loot tables: try again in a minute.</b>';
    });
}
document.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'hq') { H.q = t.value.trim(); renderHerbTable(); return; }
  if (t.id === 'dq') { D.q = t.value.trim(); renderDungeonTable(); return; }
  if (t.id === 'health') {
    clearTimeout(dpsTyping);
    dpsTyping = setTimeout(() => {
      const h = parseFloat(t.value);
      if (!Number.isFinite(h) || h < 1 || h === S.health) return;
      S.health = Math.min(1e6, h);
      save();
      buildMobRows();
      renderTable();
      if (S.mob) void openMob(S.mob, false);
    }, 400);
    return;
  }
  if (t.id === 'gdps') {
    clearTimeout(dpsTyping);
    dpsTyping = setTimeout(() => { const d = parseFloat(t.value); if (!Number.isFinite(d) || d < 1) return; S.gdps = Math.min(500000, d); save(); void renderDungeons(); }, 400);
    return;
  }
  if (t.id === 'dcut') {
    clearTimeout(cutTyping);
    cutTyping = setTimeout(() => { $<HTMLInputElement>('#cut').value = t.value; setCut(cutOf(parseFloat(t.value))); }, 400);
    return;
  }
  if (t.id === 'rscrub') { H.play.t = (+t.value / 1000) * H.play.total; followRider(0); return; }
  if (t.id === 'dloot-q') { D.lootQ = t.value.trim(); const r = D.rows.find((x) => x.name === D.open); if (r) renderPools(r); return; }
  if (t.id === 'loot-q') {
    clearTimeout(lootTyping);
    lootTyping = setTimeout(() => { S.loot.q = t.value.trim(); void refreshLoot(); }, 120);
    return;
  }
  if (t.id === 'dps' || t.id === 'hdps') {
    // One setting, shown in both Grinding's and Herbing's settings.
    clearTimeout(dpsTyping);
    dpsTyping = setTimeout(() => {
      const d = parseFloat(t.value);
      if (!Number.isFinite(d) || d < 1 || d === S.dps) return;
      S.dps = Math.min(100000, d);
      $<HTMLInputElement>(t.id === 'dps' ? '#hdps' : '#dps').value = String(S.dps);
      save();
      buildMobRows();
      renderTable();
      if (S.mob) void openMob(S.mob, false);
      if (H.rows.length || H.open) void renderHerbs().then(() => { if (H.open) void openRoute(H.open); });
    }, 400);
    return;
  }
  if (t.id === 'cut') {
    clearTimeout(cutTyping);
    cutTyping = setTimeout(() => setCut(cutOf(parseFloat(t.value))), 400);
    return;
  }
  if (t.id !== 'q') return;
  clearTimeout(typing);
  typing = setTimeout(() => { S.q = t.value.trim(); S.limit = PAGE; renderTable(); }, 120);
});
function setSettings(open: boolean, id = 'settings'): void {
  $(`#${id}`).hidden = !open;
  $(`#${id}-btn`).setAttribute('aria-expanded', String(open));
}
document.addEventListener('keydown', (e) => {
  for (const id of ['settings', 'hsettings', 'dsettings']) if (e.key === 'Escape' && !$(`#${id}`).hidden) { setSettings(false, id); return; }
  if (e.key === 'Escape') {
    if (S.menu) { S.menu = false; renderFilters(); return; }
    if (S.item || S.mob || H.open || D.open) closeItem();
  }
  if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
    e.preventDefault();
    $(dungeonOn() ? '#dq' : $('#herbs').hidden ? '#q' : '#hq').focus();
  }
});
// An old link with a hash followed on the open page: open what it names (sync then drops the hash).
window.addEventListener('hashchange', () => {
  const p = parseHash(location.hash);
  if (!p || !S.meta) return;
  S.mob = p.mob ?? 0;
  S.item = p.item ?? 0;
  if (p.house !== S.house?.key && meta().houses.some((x) => x.key === p.house)) void loadHouse(p.house);
  else renderAll();
});

/* ---------- boot ---------- */
void (async function boot() {
  // The herb and mining board: a placeholder row for each zone with a loop (kept for switching tabs).
  const hsk = document.querySelector('#hgrid tbody tr.sk');
  if (hsk) { H.skeleton = hsk.outerHTML; $('#hgrid tbody').innerHTML = H.skeleton.repeat(HERB_ZONES); }
  loadSettings('herb');
  try { setMode(localStorage.getItem('ff:mode') ?? 'grind'); } catch { /* default tab */ }
  // The beta switch (?beta=1 / ?beta=0) was read in the page's head; it doesn't stay in the URL.
  if (new URLSearchParams(location.search).has('beta')) history.replaceState(null, '', location.pathname + location.hash);
  // The real table header straight away, above the skeleton rows the page starts with.
  $('#grid thead').innerHTML = head(MOB_COLS, ...MOB_SORT);
  // A full first page of placeholder rows (the page itself starts with a few): the board always fills it.
  const sk = document.querySelector('#grid tbody tr.sk');
  if (sk) $('#grid tbody').innerHTML = sk.outerHTML.repeat(PAGE);
  const saved = load();
  // The page the URL names (/herbing/felwood, /item/2589, ...); an old #us-110-mob-1837 link still opens its panel.
  const view = readPath(location.pathname);
  const link = parseHash(location.hash);
  if (view.mode) setMode(view.mode);
  if (view.route) H.want = view.route;
  if (view.dungeon) D.want = view.dungeon;
  const browser = (navigator.language || 'en').toLowerCase();
  const guess = browser.startsWith('zh-tw') || browser.startsWith('zh-hk') ? 'tw' : browser.slice(0, 2);
  S.lang = isLang(saved.lang) ? saved.lang : isLang(guess) ? guess : 'en';
  if (Array.isArray(saved.mf)) {
    S.mfilters = new Set(saved.mf.filter((x) => x in MOB_FILTERS));
    // Saved before the Confidence section existed: start it at its default (High and Medium).
    if (!saved.mf.some((x) => x.startsWith('conf'))) { S.mfilters.add('confHigh'); S.mfilters.add('confMed'); }
  }
  if (typeof saved.d === 'number' && saved.d >= 1) S.dps = saved.d;
  if (typeof saved.tr === 'number' && TRAVELS.includes(saved.tr)) S.travel = saved.tr;
  if (typeof saved.gd === 'number' && saved.gd >= 1) S.gdps = saved.gd;
  if (typeof saved.hl === 'number' && saved.hl >= 1) S.health = saved.hl;
  $<HTMLInputElement>('#health').value = String(S.health);
  $<HTMLInputElement>('#gdps').value = String(S.gdps);
  if (saved.db === '0' || saved.db === '1') $<HTMLSelectElement>('#dboxes').value = saved.db;
  if (saved.du === 'boss' || saved.du === 'full') $<HTMLSelectElement>('#drun').value = saved.du;
  if (saved.dr === '0' || saved.dr === '1') $<HTMLSelectElement>('#dreals').value = saved.dr;
  if (saved.dg !== undefined && ['', 'h', 'o', 'ho'].includes(saved.dg)) $<HTMLSelectElement>('#dgather').value = saved.dg;
  $<HTMLSelectElement>('#travel').value = String(S.travel);
  $<HTMLInputElement>('#dps').value = $<HTMLInputElement>('#hdps').value = String(S.dps);
  if (typeof saved.ly === 'number' && LAYER_HOPS.includes(saved.ly)) S.hops = saved.ly;
  $('#hops').innerHTML = $('#hhops').innerHTML = LAYER_HOPS.map((n) => `<option value="${n}" ${n === S.hops ? 'selected' : ''}>${n || 'Off'}</option>`).join('');
  if (typeof saved.c === 'number') S.cut = cutOf(saved.c);
  $<HTMLInputElement>('#cut').value = S.cut ? String(S.cut) : '';
  renderFilters();
  S.mob = view.mob ?? (view.item ? 0 : link?.mob) ?? 0;
  S.item = view.item ?? (view.mob ? 0 : link?.item) ?? 0;
  try {
    const [m, v] = await Promise.all([get<Meta>('data/meta.json'), get<Version>('data/loot/version.json')]);
    S.meta = m;
    S.version = v;
    for (const c of m.categories) S.cats[c.key] = c;
    const [items, mobs, icons, fights] = await Promise.all([
      get<Items>('data/loot/items.json'), get<MobRow[]>('data/loot/mobs.json'), get<Icons>('data/icons.json').catch(() => S.icons), get<FightsFile>('data/fights.json').catch((): FightsFile => ({ mobs: {}, pulls: {} })), loadLang(S.lang),
    ]);
    S.fights = fights;
    S.items = items;
    S.mobs = mobs;
    S.icons = icons;
    S.mobById = new Map(mobs.map((x) => [x[0], x]));
    learnTypical();
    const want = link?.house ?? saved.h ?? m.houses[0]?.key ?? '';
    await loadHouse(m.houses.some((h) => h.key === want) ? want : (m.houses[0]?.key ?? ''));
    S.booted = true;
  } catch (err) {
    $('#status').innerHTML = `<span class="pulse stale"></span><span>Couldn't load the market data. Try again in a minute.</span>`;
    console.error(err);
  }
})();
