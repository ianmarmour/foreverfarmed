// Loot Ledger: what to farm in WoW Forever. Reads data/meta.json, data/loot/* (loot tables), data/icons.json and
// data/h/<region>-<house>.json (one auction house, refreshed hourly). Compiled to public/app.js by `npm run web`.
// Views live in the URL hash as plain names: #us-110, #us-110-items, #us-110-mob-1837, #us-110-item-2589.
import type {
  Category, HouseFile, Icons, ItemRow, Items, Kind, Meta, MobRow, MobSource, Names, PoolChunk, PoolEntry, Source, SourceKind, Version,
} from '../shared/types.d.ts';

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

// What "worth farming" means. Every condition must hold.
const FARM = { minDrop: 2, minSold: 20, minGold: 20 * 10000, maxStock: 7, minPer100: 10 * 10000 };
const SOURCES: Record<SourceKind, { label: string; one: string; unit: string }> = {
  m: { label: 'Mob drops', one: 'Mob drop', unit: 'kills' },
  s: { label: 'Skinning', one: 'Skinning', unit: 'skins' },
  h: { label: 'Herbalism', one: 'Herbalism', unit: 'nodes' },
  o: { label: 'Mining', one: 'Mining', unit: 'nodes' },
  f: { label: 'Fishing', one: 'Fishing', unit: 'casts' },
};

interface Col { key: string; label: string; cls?: string; nosort?: boolean; l?: boolean }
const COLS: Col[] = [
  { key: 'rk', label: '#', cls: 'col-rk', nosort: true },
  { key: 'name', label: 'Item', l: true },
  { key: 'price', label: 'Price' },
  { key: 'chg', label: '24h', cls: 'col-chg' },
  { key: 'sp', label: 'Trend', cls: 'col-sp', nosort: true },
  { key: 'sold', label: 'Sold / day', cls: 'col-sold' },
  { key: 'gold', label: 'Gold / day', cls: 'col-gold' },
  { key: 'supply', label: 'Stock', cls: 'col-stock' },
  { key: 'drop', label: 'Drop', cls: 'col-drop' },
  { key: 'per100', label: 'Per 100' },
];
const MOB_COLS: Col[] = [
  { key: 'rk', label: '#', cls: 'col-rk', nosort: true },
  { key: 'name', label: 'Mob', l: true },
  { key: 'perHour', label: 'Gold / hour' },
  { key: 'per100', label: 'Gold / 100 kills' },
  { key: 'ahShare', label: 'From AH sales', cls: 'col-ah' },
  { key: 'drops', label: 'Best drops on your auction house', l: true, cls: 'col-drops', nosort: true },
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
interface Check { ok: boolean; text: string }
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
  best: Src | null;
  drop: number | null;
  per100: number | null;
  checks: Check[];
  worth: boolean;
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
  /** Seconds a kill takes you: health / DPS + the run to the next spawn + looting. */
  secs: number;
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
}

// Filters: inside a group any may match; across groups all must. 'only' filters each must hold.
const MOB_FILTERS: Record<string, { label: string; group: string; test: (m: MobView) => boolean }> = {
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
  hostile: { label: 'No guards or event spawns', group: 'only', test: (m) => !(m.flags & 3) },
  newf: { label: 'New in Forever', group: 'only', test: (m) => !!(m.flags & 4) },
  measured: { label: 'Rates measured in Forever', group: 'only', test: (m) => m.kills >= 20 },
  // Not a filter: it adds each skinnable mob's skins to its gold, so every mob stays listed.
  skin: { label: 'Count skins in the gold', group: 'skin', test: () => true },
  skinnable: { label: 'Skinnable only', group: 'only', test: (m) => !!(m.flags & 8) },
};
const MOB_MENU: [string, string[]][] = [
  ['Where', ['world', 'dungeon', 'raid', 'bg', 'town', 'unknown']],
  ['Mob', ['normal', 'elite', 'rare', 'boss']],
  ['Mob level', ['lv55', 'lv45', 'lv35', 'lv25', 'lv1']],
  ['Only', ['hostile', 'newf', 'measured']],
  ['Skinning', ['skin', 'skinnable']],
];
const AH_CUT = 0.95; // the auction house keeps 5% of each sale
// Gold an hour = what a kill earns * kills an hour: your pace, unless the mob can't keep up. A mob allows
// up-at-once * 3600 / respawn kills an hour in the open world. Dungeons reset (5 instances an hour);
// raids are one clear per lockout (Zul'Gurub and Ruins of Ahn'Qiraj every 3 days, the rest weekly).
// Your pace on each mob: a kill takes its health / your DPS, then you run to the next one and loot.
const DEFAULT_DPS = 350; // about the median of the classes at level 60
const RUN_SPEED = 7; // yards a second on foot
const LOOT_SECS = 3; // looting and pulling the next one
// Layering: every layer has its own copy of the open world's spawns, and you can hop up to 10 times an hour.
// Each hop lands you among a fresh set of the mob (up at once), on top of what respawns where you are.
const LAYER_HOPS = [0, 1, 2, 3, 4, 5, 6, 8, 10];
const DEFAULT_LAYER_HOPS = 10;
const layered = (k: Kind): boolean => k === 'w' || k === 't';
const RESETS_PER_HOUR = 5;
const LOCKOUT_HOURS: Record<string, number> = { "Zul'Gurub": 72, "Ruins of Ahn'Qiraj": 72 };
const RAID_LOCKOUT = 168;
const ASSUMED_RESPAWN = 300; // a mob 1.12 doesn't know: the usual open-world timer
const PAGE = 100;
const DEFAULT_FILTERS = ['farm'];
const DEFAULT_MOB_FILTERS = ['world', 'normal', 'hostile']; // solo farming: elites take far longer per kill
const STORE = 'loot-ledger';

type Sort = [string, number];
const S = {
  meta: null as Meta | null,
  version: null as Version | null,
  items: {} as Items,
  cats: {} as Record<string, Category>,
  mobs: [] as MobRow[],
  mobById: new Map<number, MobRow>(),
  house: null as Meta['houses'][number] | null,
  data: null as HouseFile | null,
  rows: [] as Row[],
  byId: new Map<number, Row>(),
  shown: new Map<number, Row>(),
  names: { i: {}, n: {} } as Names,
  icons: { size: 48, cols: 32, sheets: [], at: {}, items: {} } as Icons,
  filters: new Set(DEFAULT_FILTERS),
  q: '',
  lang: 'en' as Lang,
  sort: null as Sort | null,
  limit: PAGE,
  item: 0,
  menu: false,
  view: 'mobs' as 'mobs' | 'items',
  mobRows: [] as MobView[],
  mfilters: new Set(DEFAULT_MOB_FILTERS),
  msort: null as Sort | null,
  mob: 0,
  dps: DEFAULT_DPS,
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
  loot: { all: false, by: 'value' as 'value' | 'chance', q: '' },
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
const goldText = (c: number): string => (c >= 10000 ? `${fmtInt(Math.floor(c / 10000))}g` : moneyText(c));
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
function supplyText(r: Row): string {
  if (r.qty === 0 && r.sold > 0) return 'sold out';
  if (r.supply === null) return 'forever (no sales)';
  if (r.supply < 1) return `${Math.max(1, Math.round(r.supply * 24))} h`;
  return r.supply < 10 ? `${r.supply.toFixed(1)} days` : `${Math.round(r.supply)} days`;
}
function supply(r: Row): string {
  if (r.qty === 0 && r.sold > 0) return '<span class="out">sold out</span>';
  if (r.supply === null) return '<span class="flat">∞</span>';
  if (r.supply < 1) return `<span class="tight">${Math.max(1, Math.round(r.supply * 24))}h</span>`;
  return r.supply < 10 ? `${r.supply.toFixed(1)}d` : `${Math.round(r.supply)}d`;
}
const pct = (v: number | null | undefined): string =>
  v === null || v === undefined ? '—' : v >= 10 ? `${Math.round(v)}%` : v >= 1 ? `${v.toFixed(1)}%` : v >= 0.1 ? `${v.toFixed(2)}%` : v > 0 ? `${+v.toPrecision(2)}%` : '?';
const units = (v: number): string => (v >= 10 ? fmtInt(v) : v >= 0.1 ? v.toFixed(1) : v > 0 ? String(+v.toPrecision(2)) : '0');
const utc = (ts: number): string => new Date(ts * 1000).toISOString().slice(11, 16);
function ago(ts: number): string {
  const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
  return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.floor(m / 60)} h ${m % 60} min ago` : `${Math.floor(m / 1440)} days ago`;
}
/** An item's icon from the sprite sheets (the page can't load images from other sites). */
function icon(id: number, size = 28): string {
  const key = S.items[id]?.[3] ?? S.icons.items[id];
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
const lvlText = (min: number, max: number, flags = 0): string => (flags & 32 ? '??' : !max ? '?' : min === max ? `${min}` : `${min}–${max}`);
const rankBadge = (rank: number): string => {
  const r = RANKS[rank];
  return r ? `<span class="badge ${r[1]}">${r[0]}</span>` : '';
};
const factionName = (f: string): string => FACTIONS.find((x) => x[0] === f)?.[1] ?? f;
const houseLabel = (): string => `${house().region.toUpperCase()} ${esc(house().ruleset)}* ${esc(factionName(house().faction))}`;

function spark(vals: (number | null)[], w = 100, h = 28): string {
  const pts = vals.flatMap((v, i): [number, number][] => (v === null ? [] : [[i, v]]));
  if (pts.length < 2) return '<span class="flat">—</span>';
  const ys = pts.map((p) => p[1]);
  const lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const n = Math.max(vals.length - 1, 1);
  const d = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${((i / n) * (w - 2) + 1).toFixed(1)} ${(h - 3 - ((v - lo) / span) * (h - 6)).toFixed(1)}`).join('');
  const up = (ys.at(-1) ?? 0) >= (ys[0] ?? 0);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="${up ? 'var(--up)' : 'var(--down)'}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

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
const bestOf = (src: Srcs): Src | null => (Array.isArray(src) ? (src.find((s) => !s.nf && s.pct > 0 && s.pct >= S.cut) ?? null) : null);

/** An item as a table row, from its market data on this house (or none: not listed here). */
function makeRow(id: number, m?: HouseFile['rows'][number]): Row {
  const it = S.items[id];
  const src = sourcesOf(id);
  const r: Row = {
    id, price: m?.[1] ?? null, min: m?.[2] ?? null, qty: m?.[3] ?? 0, chg: m?.[4] ?? null, sold: m?.[5] ?? 0, gold: m?.[6] ?? 0,
    sp: m?.[7] ?? [], sq: m?.[8] ?? [], gone: m?.[9] ?? null, q: qualityOf(it), cat: it?.[2] ?? 'other', flags: it?.[6] ?? 0,
    nsrc: it?.[7] ?? 0, supply: m && m[5] > 0 ? m[3] / m[5] : null, src, best: null, drop: null, per100: null, checks: [], worth: false,
  };
  return withSource(r, bestOf(src));
}

function buildRows(): void {
  S.rows = data().rows.map((r) => makeRow(r[0], r));
  S.byId = new Map(S.rows.map((r) => [r.id, r]));
}

/** An item's row on this house, or a stand-in when nobody lists it here. */
const itemRef = (id: number): Row => S.byId.get(id) ?? makeRow(id);

/** The row's numbers when farmed from one particular source. */
function withSource(r: Row, best: Src | null): Row {
  const x: Row = { ...r, best, drop: best ? best.pct : null, per100: best && r.price ? r.price * best.per * 100 : null };
  x.checks = farmChecks(x);
  x.worth = x.checks.every((c) => c.ok);
  return x;
}

function farmChecks(r: Row): Check[] {
  const unit = r.best ? SOURCES[r.best.k].unit : 'kills';
  const cat = S.cats[r.cat];
  let src: string;
  if (r.src === null) src = 'New in Forever: no drop data recorded yet';
  else if (r.src === 'v') src = 'Sold by vendors: buy it instead';
  else if (!r.best) src = r.src.length ? 'Only bosses, rares, raids or town NPCs drop it' : 'No mob, node or fishing spot gives it';
  else if (r.best.k === 'm') src = `Drops ${pct(r.drop)} of the time from ${r.best.name}`;
  else if (r.best.k === 'f') src = `${pct(r.drop)} of fishing casts`;
  else src = `${SOURCES[r.best.k].one}: ${pct(r.drop)} of ${unit}`;
  if (r.best && (r.drop ?? 0) < FARM.minDrop) src += ` (min ${FARM.minDrop}%)`;
  return [
    { ok: !!cat?.farm, text: cat?.farm ? `${cat.label}: a raw material` : `${cat?.label ?? 'Other'}: ${['weapon', 'armor', 'recipe', 'container'].includes(r.cat) ? 'not a raw material' : 'made by players, not farmed'}` },
    { ok: !!r.best && (r.drop ?? 0) >= FARM.minDrop, text: src },
    { ok: r.sold >= FARM.minSold, text: `Sells about ${fmtInt(r.sold)} a day (min ${FARM.minSold})` },
    { ok: r.gold >= FARM.minGold, text: `About ${goldText(r.gold)} traded a day (min ${FARM.minGold / 10000}g)` },
    { ok: r.supply !== null && r.supply <= FARM.maxStock, text: `Stock listed lasts ${supplyText(r)} (max ${FARM.maxStock} days)` },
    { ok: r.per100 !== null && r.per100 >= FARM.minPer100, text: `${r.per100 !== null ? goldText(r.per100) : 'Nothing'} per 100 ${unit} (min ${FARM.minPer100 / 10000}g)` },
  ];
}

/** What n units of an item earn here: what units really sold for minus the AH cut, for as many as sell in a day; vendor price for the rest. */
function earn(id: number, n: number): { total: number; ah: number } {
  const r = S.byId.get(id);
  const sell = S.items[id]?.[4] ?? 0;
  // Vendors sell it without limit: nobody pays more on the AH. Otherwise count what units really sold for
  // (gold traded / units sold), never above today's market price: one silly listing can't inflate it.
  if (!r?.price || r.sold < 5 || S.items[id]?.[5] === 'v') return { total: n * sell, ah: 0 };
  const onAh = Math.min(n, r.sold);
  const ah = onAh * Math.min(r.price, r.gold / r.sold) * AH_CUT;
  return { total: ah + (n - onAh) * sell, ah };
}

function buildMobRows(): void {
  // Gold per 100 kills over each mob's FULL loot table is worked out with the hourly data (data/h/*.json); if that
  // file predates the loot tables, fall back to each mob's notable drops.
  const vals = data().loot === version().hash ? new Map(data().mobs.map((v) => [v[0], v])) : new Map<number, HouseFile['mobs'][number]>();
  const skinOn = (S.builtSkin = S.mfilters.has('skin'));
  const cut = S.cut > 0 && S.allPools ? cutValues(skinOn) : null;
  S.mobRows = S.mobs.map((m): MobView => {
    const [id, name, min, max, rank, place, kind, spawns, coin, kills, flags, notable, pool, respawn = 0, live = spawns, hp0 = 0, gap0 = 0] = m;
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
    const cap = capOf(kind, place, live, respawn);
    const hp = hp0 || typicalHp(rank, max);
    // With only some spawn points up at once (a pool), the nearest live one is further away: spacing grows with sqrt.
    const gap = spawns > 1 ? (gap0 || S.typical.gap) * Math.sqrt(Math.max(1, spawns / Math.max(live, 1))) : 0;
    const secs = hp / S.dps + gap / RUN_SPEED + LOOT_SECS;
    const kph = Math.min(3600 / secs, cap);
    return { id, m, name, min, max, rank, place, kind, spawns, respawn, live, cap, hp, gap, secs, kph, perHour: (per100 / 100) * kph, coin, kills, flags, notable, pool, per100, ah, ahShare: per100 ? ah / per100 : 0, top, skin100,
      spike: (data().loot === version().hash && data().spikes?.[id]) || null };
  });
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
  const own = (live * 3600) / (respawn || ASSUMED_RESPAWN);
  return layered(kind) ? own + live * S.hops : own;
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
const defaultSort = (): Sort => (S.filters.has('farm') ? ['per100', -1] : ['gold', -1]);
const rowValue = (r: Row, key: string): string | number | null => {
  switch (key) {
    case 'name': return itemName(r.id);
    case 'price': return r.price;
    case 'chg': return r.chg;
    case 'sold': return r.sold;
    case 'gold': return r.gold;
    case 'supply': return r.supply;
    case 'drop': return r.drop;
    case 'per100': return r.per100;
    default: return null;
  }
};
function view(): Row[] {
  const f = S.filters;
  const srcs = [...f].filter((x) => x.startsWith('src:')).map((x) => x.slice(4));
  const cats = [...f].filter((x) => x.startsWith('cat:')).map((x) => x.slice(4));
  let rows = S.rows;
  // Filtering by how you get it: judge and show each item by its best source of that kind.
  if (srcs.length)
    rows = rows.flatMap((r) => {
      const s = Array.isArray(r.src) ? r.src.find((x) => srcs.includes(x.k) && !x.nf && x.pct >= Math.max(FARM.minDrop, S.cut)) : undefined;
      return s ? [s === r.best ? r : withSource(r, s)] : [];
    });
  if (S.q) {
    const q = norm(S.q);
    rows = rows.filter((r) => norm(itemName(r.id)).includes(q) || norm(S.items[r.id]?.[0] ?? '').includes(q));
  } else rows = rows.filter((r) => r.price);
  if (f.has('farm')) rows = rows.filter((r) => r.worth);
  if (cats.length) rows = rows.filter((r) => cats.includes(r.cat));
  const [key, dir] = S.sort ?? defaultSort();
  return [...rows].sort((a, b) => {
    const x = rowValue(a, key), y = rowValue(b, key);
    if (x === null) return 1;
    if (y === null) return -1;
    if (typeof x === 'string' || typeof y === 'string') return dir * String(x).localeCompare(String(y));
    return dir * (x - y) || b.gold - a.gold || b.qty - a.qty;
  });
}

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
  let rows = S.mobRows;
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
  return [...rows].sort((a, b) => (key === 'name' ? dir * mobName(a.m).localeCompare(mobName(b.m)) : dir * (mobValue(a, key) - mobValue(b, key))) || b.perHour - a.perHour || b.per100 - a.per100);
}

function filterLabel(id: string): string {
  if (id === 'farm') return 'Worth farming';
  if (id.startsWith('src:')) return SOURCES[id.slice(4) as SourceKind]?.label ?? id;
  if (id.startsWith('cat:')) return S.cats[id.slice(4)]?.label ?? id;
  return id;
}

/* ---------- render ---------- */
function renderControls(): void {
  const h = house();
  const houses = meta().houses;
  const regions = [...new Set(houses.map((x) => x.region))];
  const rulesets = [...new Set(houses.filter((x) => x.region === h.region).map((x) => x.ruleset))];
  const seg = (items: [string, string][], cur: string, kind: string): string =>
    `<div class="seg" role="group" aria-label="${kind}">${items.map(([v, label]) => `<button class="${esc(v)}" data-${kind}="${esc(v)}" aria-pressed="${v === cur}">${esc(label)}</button>`).join('')}</div>`;
  $('#controls').innerHTML =
    seg(regions.map((r): [string, string] => [r, r.toUpperCase()]), h.region, 'region') +
    `<select class="pick" id="ruleset" aria-label="Ruleset">${rulesets.map((r) => `<option value="${esc(r)}" ${r === h.ruleset ? 'selected' : ''}>${esc(r)}*</option>`).join('')}</select>` +
    seg(FACTIONS.filter(([f]) => houses.some((x) => x.region === h.region && x.faction === f)), h.faction, 'faction') +
    `<select class="pick" id="lang" aria-label="Language">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === S.lang ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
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
  const stale = Date.now() / 1000 - d.ts > 2 * 3600;
  const h = house();
  $('#status').innerHTML =
    `<span class="pulse${stale ? ' stale' : ''}"></span>` +
    `<span>Auction house <b>${h.region.toUpperCase()} · ${esc(h.ruleset)}* · ${esc(factionName(h.faction))}</b></span>` +
    `<span>Blizzard data from <b>${utc(d.ts)} UTC</b> (${ago(d.ts)})</span>` +
    `<span>Sales estimated from <b>${d.flowHours} h</b> of trading${d.flowHours < 24 ? ', scaled to a day' : ''}</span>` +
    `<span>Loot tables <b>${esc(version().build)}</b> · ${fmtInt(S.mobs.length)} mobs · ${fmtInt(version().forever.kills)} Forever corpses recorded</span>`;
}

function renderView(): void {
  $<HTMLInputElement>('#q').placeholder = S.view === 'mobs' ? 'Search a mob, a zone or an item it drops…' : 'Search any item…';
  $('#views').innerHTML = ([['mobs', 'Mobs to farm'], ['items', 'Items to farm']] as const)
    .map(([v, label]) => `<button data-view="${v}" aria-pressed="${S.view === v}">${label}</button>`).join('');
}

function chips(active: string[], attr: string, label: (id: string) => string, cls: (id: string) => string = () => ''): string {
  return active.map((id) => `<button class="chip${cls(id)}" data-${attr}="${esc(id)}" title="Remove this filter">${esc(label(id))}<span aria-hidden="true">✕</span></button>`).join('') +
    `<button class="add" id="add" aria-expanded="${S.menu}" aria-controls="menu">+ Add filter</button>` +
    (active.length > 1 ? `<button class="clear" id="clear">Clear all</button>` : '');
}

function renderFilters(): void {
  renderView();
  const menu = $('#menu');
  menu.hidden = !S.menu;
  if (S.view === 'mobs') {
    $('#chips').innerHTML = chips([...S.mfilters], 'unmfilter', (id) => MOB_FILTERS[id]?.label ?? id);
    const opt = (id: string): string => `<button class="opt" data-mfilter="${id}" aria-pressed="${S.mfilters.has(id)}">${esc(MOB_FILTERS[id]?.label ?? id)}</button>`;
    menu.innerHTML = MOB_MENU.map(([h, ids]) => `<div class="mg"><div class="mh">${h}</div>${ids.map(opt).join('')}</div>`).join('');
    return;
  }
  $('#chips').innerHTML = chips([...S.filters], 'unfilter', filterLabel, (id) => (id === 'farm' ? ' chip-farm' : ''));
  const opt = (id: string, label: string, note = ''): string =>
    `<button class="opt" data-filter="${esc(id)}" aria-pressed="${S.filters.has(id)}">${esc(label)}${note ? `<small>${note}</small>` : ''}</button>`;
  const cats = meta().categories.filter((c) => c.key !== 'other');
  menu.innerHTML = `
    <div class="mg"><div class="mh">Farm check</div>${opt('farm', 'Worth farming', 'meets every condition')}</div>
    <div class="mg"><div class="mh">How you get it</div>${Object.entries(SOURCES).map(([k, v]) => opt(`src:${k}`, v.label)).join('')}</div>
    <div class="mg"><div class="mh">Raw materials</div>${cats.filter((c) => c.farm).map((c) => opt(`cat:${c.key}`, c.label)).join('')}</div>
    <div class="mg"><div class="mh">Everything else</div>${cats.filter((c) => !c.farm).map((c) => opt(`cat:${c.key}`, c.label)).join('')}</div>`;
}

function srcLine(r: Row): string {
  if (r.src === null) return '<span class="badge b-new">New in Forever</span>';
  if (r.src === 'v') return 'Sold by vendors';
  const first = r.src[0];
  if (!r.best) return first ? `Only from ${esc(first.name)}${rankBadge(first.rank)}` : 'Crafted or disenchanted';
  const s = r.best;
  if (s.k === 'h' || s.k === 'o') return `${SOURCES[s.k].one} · ${esc(s.name)}`;
  if (s.k === 'f') return `Fishing · ${esc(s.name !== 'Open water' ? s.name : s.place)}`;
  return `${SOURCES[s.k].one} · ${esc(s.name)} <span class="lv">${lvlText(s.min, s.max, s.mflags)}</span>${rankBadge(s.rank)}`;
}

function mobLine(m: MobView): string {
  return `${esc(m.place)} · level ${lvlText(m.min, m.max, m.flags)}${rankBadge(m.rank)}${m.flags & 4 ? '<span class="badge b-new">New</span>' : ''}${m.flags & 1 ? '<span class="badge b-faction">Faction NPC</span>' : ''}${m.flags & 2 ? '<span class="badge b-dim">Event</span>' : ''}`;
}

function head(cols: Col[], skey: string, sdir: number): string {
  return `<tr>${cols.map((c) => `<th class="${c.l ? 'l ' : ''}${c.cls ?? ''}${c.nosort ? ' nosort' : ''}" ${c.nosort ? '' : `data-sort="${c.key}"`} ${skey === c.key ? `aria-sort="${sdir > 0 ? 'ascending' : 'descending'}"` : ''}>${c.label}</th>`).join('')}</tr>`;
}

function renderMore(total: number): void {
  const more = $('#more');
  more.hidden = total <= S.limit;
  more.textContent = `Show more (${fmtInt(total - S.limit)} left)`;
}

function renderMobTable(): void {
  const rows = mobView();
  const [skey, sdir] = S.msort ?? MOB_SORT;
  $('#grid thead').innerHTML = head(MOB_COLS, skey, sdir);
  const shown = rows.slice(0, S.limit);
  $('#grid tbody').innerHTML = shown.length
    ? shown.map((m, i) => {
      const first = m.top[0];
      return `<tr data-mob="${m.id}">
        <td class="rk col-rk">${i + 1}</td>
        <td class="item mob"><b title="${esc(mobName(m.m))}">${esc(mobName(m.m))}</b><small>${mobLine(m)}</small>${first ? `<small class="m-top" title="${esc(itemName(first[0]))} ${pct(first[1])}">${icon(first[0], 16)}<span>${esc(itemName(first[0]))} ${pct(first[1])}</span></small>` : '<small class="m-top">&nbsp;</small>'}</td>
        <td class="gold big" title="${m.cap ? esc(paceTip(m)) : ''}">${m.cap ? money(m.perHour, true) : '<span class="flat">—</span>'}${m.spike ? `<span class="warn" title="Low confidence: worth ${m.spike[0]}× its usual value because ${esc(itemName(m.spike[1]))} is selling far above its usual price. Open the mob for details.">⚠</span>` : ''}</td>
        <td class="gold">${money(m.per100, true)}</td>
        <td class="col-ah">${m.per100 ? `${Math.round(m.ahShare * 100)}%` : '—'}</td>
        <td class="col-drops l">${m.top.length ? `<div class="drops">${m.top.map(([id, p]) => {
          const r = itemRef(id);
          return `<span class="drop" title="${esc(itemName(id))}: ${pct(p)} drop">${icon(id, 20)}<span class="dn q-${r.q}">${esc(itemName(id))}</span><span class="dp">${pct(p)}</span></span>`;
        }).join('')}</div>` : '<span class="flat">Coin and vendor items only</span>'}</td>
        <td class="col-pool pool">${fmtInt(m.pool)}<small>items</small></td>
        <td class="col-spawns">${m.spawns ? fmtInt(m.spawns) : '<span class="flat">—</span>'}${m.spawns && m.live < m.spawns - 0.5 ? `<small>${kphText(m.live)} up at once</small>` : ''}</td>
        <td class="col-spawns">${respawnText(m) || `<span class="flat" title="Not in the 1.12 spawn tables: counted as ${durText(ASSUMED_RESPAWN)}">?</span>`}</td>
      </tr>`;
    }).join('')
    : `<tr><td class="empty" colspan="${MOB_COLS.length}">No mob matches. Try another search or remove a filter.</td></tr>`;
  renderMore(rows.length);
  $('#hint').innerHTML = `<b>${fmtInt(rows.length)}</b> of ${fmtInt(S.mobRows.length)} mobs${S.q ? ` matching “${esc(S.q)}” (mob, zone or a drop)` : ''}. <b>Gold / hour</b> = what a kill earns × kills an hour at your <b>DPS</b> (set above): each kill takes the mob's health ÷ DPS, plus the run to its next spawn at ${RUN_SPEED} yards a second and ${LOOT_SECS} s to loot, with <label class="pace"><select id="hops" aria-label="Layer hops an hour">${LAYER_HOPS.map((n) => `<option value="${n}" ${n === S.hops ? 'selected' : ''}>${n ? `${n} layer hop${n === 1 ? '' : 's'}` : 'no layering'}</option>`).join('')}</select> an hour</label>; fewer when its spawns can't keep up (spawns up at once × 3600 ÷ respawn${S.hops ? `, plus a fresh set of the open-world spawns on each of ${S.hops} layer hop${S.hops === 1 ? '' : 's'}` : ''}; dungeons reset 5 times an hour, raids once a lockout). A kill is worth its <b>full loot table</b> on this auction house: each item at today's price minus the 5% AH cut, for as many as sell in a day, vendor value for the rest, plus coin${S.builtSkin ? ', <b>plus the skins</b> of every skinnable corpse' : ''}${S.cut > 0 ? `. Only drops of <b>${pct(S.cut)}+</b> count (Min drop)${S.allPools ? '' : ': loading every loot table…'}` : ''}. Click a mob for every item it can drop.${S.builtSkin ? '' : ' Skinners: turn on <b>Count skins in the gold</b> under Filters.'}`;
}

function renderTable(): void {
  if (S.view === 'mobs') return renderMobTable();
  const rows = view();
  const [skey, sdir] = S.sort ?? defaultSort();
  $('#grid thead').innerHTML = head(COLS, skey, sdir);
  S.shown = new Map(rows.map((r) => [r.id, r]));
  const shown = rows.slice(0, S.limit);
  $('#grid tbody').innerHTML = shown.length
    ? shown.map((r, i) => `<tr data-item="${r.id}">
        <td class="rk col-rk">${i + 1}</td>
        <td class="item"><div class="item-cell">${icon(r.id)}<div class="item-text"><b class="q-${r.q}" title="${esc(itemName(r.id))}">${esc(itemName(r.id))}</b><small>${srcLine(r)}</small></div></div></td>
        <td>${money(r.price)}</td>
        <td class="col-chg">${chg(r.chg)}</td>
        <td class="sp col-sp">${spark(r.sp)}</td>
        <td class="col-sold">${r.sold ? fmtInt(r.sold) : '<span class="flat">0</span>'}</td>
        <td class="gold col-gold">${r.gold ? money(r.gold, true) : '<span class="flat">—</span>'}</td>
        <td class="col-stock">${supply(r)}</td>
        <td class="col-drop">${r.drop !== null ? pct(r.drop) : '<span class="flat">—</span>'}</td>
        <td class="gold per">${r.per100 !== null && r.best ? `${money(r.per100, true)}<small>${SOURCES[r.best.k].unit}</small>` : '<span class="flat">—</span>'}</td>
      </tr>`).join('')
    : `<tr><td class="empty" colspan="${COLS.length}">${emptyText()}</td></tr>`;
  renderMore(rows.length);
  const n = `<b>${fmtInt(rows.length)}</b> item${rows.length === 1 ? '' : 's'}`;
  $('#hint').innerHTML = S.filters.has('farm')
    ? `${n} worth farming${S.q ? ` matching “${esc(S.q)}”` : ''}. Each is a raw material that drops at least ${FARM.minDrop}% of the time from a mob you can farm, a node or a fishing spot, sells ${FARM.minSold}+ a day, trades ${FARM.minGold / 10000}g+ a day, has under ${FARM.maxStock} days of stock listed and earns ${FARM.minPer100 / 10000}g+ per 100 kills, nodes or casts. Click an item to see each check and every source.`
    : `${n}${S.q ? ` matching “${esc(S.q)}”` : ''}. Add <b>Worth farming</b> to keep only what's worth your time.`;
  if (S.cut > 0) $('#hint').innerHTML += ` Each item is judged by its best source that gives it at least <b>${pct(S.cut)}</b> of the time (Min drop).`;
}

function emptyText(): string {
  if (S.q) return S.filters.size ? 'No item matches that search with these filters. Try removing a filter.' : 'No item matches that search on this auction house.';
  if (S.filters.has('farm')) return 'Nothing meets every condition with these filters right now. Remove a filter, or check back after the next hourly update.';
  return 'Nothing here yet. Sales data builds up with every hourly update.';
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
    return `<rect class="hot" x="${x0.toFixed(1)}" y="${T}" width="${(x1 - x0).toFixed(1)}" height="${ph}"><title>${utc(t)} UTC · ${moneyText(r.sp[i])} · ${fmtInt(r.sq[i] ?? 0)} listed</title></rect>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Price and listings history">
    <defs><linearGradient id="ga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--gold)" stop-opacity=".28"/><stop offset="1" stop-color="var(--gold)" stop-opacity="0"/></linearGradient></defs>
    ${gridY}${bars}${area ? `<path d="${area}" fill="url(#ga)"/>` : ''}<path d="${line}" fill="none" stroke="var(--gold)" stroke-width="1.8" stroke-linejoin="round"/>${dots}
    <text x="${L}" y="${H - 6}">${ts[0] !== undefined ? utc(ts[0]) : ''} UTC</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${ts.at(-1) !== undefined ? utc(ts.at(-1)!) : ''} UTC</text>${hot}
  </svg>
  <div class="legend"><span><i style="background:var(--gold)"></i>Market price</span><span><i style="background:var(--line2);height:8px"></i>Units listed</span></div>`;
}

function sourcesBlock(r: Row): string {
  if (r.src === null) return '<p class="d-note">New in WoW Forever, and nobody has recorded where it drops yet.</p>';
  if (r.src === 'v') return '<p class="d-note">Vendors sell it with unlimited stock, so farming it makes no sense.</p>';
  if (!r.src.length) return '<p class="d-note">No mob, node or fishing spot gives it. It\'s crafted, disenchanted, or comes from a quest or container.</p>';
  const rows = r.src.map((s) => {
    const isMob = s.k === 'm' || s.k === 's';
    const where = (isMob ? [`level ${lvlText(s.min, s.max, s.mflags)}`, s.place] : [s.skill ? `skill ${s.skill}` : '', s.place]).filter(Boolean).join(' · ');
    return `<div class="srow${s.nf ? ' nf' : ''}"${isMob ? ` data-mob="${s.id}"` : ''}><span class="sk">${esc(SOURCES[s.k].one)}</span><div><b>${esc(s.name)}</b>${isMob ? rankBadge(s.rank) : ''}<small>${esc(where)}</small></div><span class="su">${units(s.per * 100)} / 100</span><span class="sp2">${pct(s.pct)}</span></div>`;
  }).join('');
  const more = r.nsrc - r.src.length;
  return `<div class="d-src">${rows}</div>${more > 0 ? `<p class="d-note">…and ${fmtInt(more)} more sources. <a href="#" data-mobsearch="${esc(S.items[r.id]?.[0] ?? '')}">See every mob that drops it</a>.</p>` : ''}`;
}

function openItem(id: number, push = true): void {
  if (!S.items[id]) return closeItem();
  const r = S.shown.get(id) ?? itemRef(id);
  S.item = id;
  S.mob = 0;
  const it = S.items[id];
  const cat = S.cats[r.cat]?.label ?? '';
  const flags = it?.[6] ?? 0;
  const tags = [flags & 1 ? 'Binds when picked up' : '', flags & 4 ? 'New in Forever' : '', it?.[8] ? `Requires level ${it[8]}` : ''].filter(Boolean);
  const sell = it?.[4] ?? 0;
  $('#drawer').innerHTML = `
    <button class="close" id="close" aria-label="Close">✕</button>
    <div class="d-head">${icon(id, 56)}<div><div class="d-name q-${r.q}">${esc(itemName(id))}</div><div class="d-sub">${esc(cat)} · ${houseLabel()}${tags.length ? ` · ${esc(tags.join(' · '))}` : ''}</div></div></div>
    <div class="d-price">${money(r.price)}<span class="d-chg">${r.price ? chg(r.chg) : '<span class="flat">not listed here</span>'}</span></div>
    <p class="d-note">Market price: average of the cheapest 15% of units listed.${r.gone ? ` Last listed ${utc(r.gone)} UTC.` : ''}${sell ? ` Vendors pay ${moneyText(sell)}.` : ''}</p>
    <h3 class="d-h">Worth farming? <span class="${r.worth ? 'yes' : 'no'}">${r.worth ? 'Yes' : 'No'}</span></h3>
    <ul class="checks">${r.checks.map((c) => `<li class="${c.ok ? 'ok' : 'ko'}">${esc(c.text)}</li>`).join('')}</ul>
    <h3 class="d-h">Where to get it</h3>
    ${sourcesBlock(r)}
    ${r.sp.some((v) => v !== null) ? `<h3 class="d-h">Price, last ${data().spark.length} updates</h3>${chart(r)}` : ''}
    <div class="d-stats">
      <div><span>Cheapest now</span><b>${money(r.min)}</b></div>
      <div><span>Listed now</span><b>${fmtInt(r.qty)}</b></div>
      <div><span>Stock lasts</span><b>${supply(r)}</b></div>
      <div><span>Sold / day (est.)</span><b>${fmtInt(r.sold)}</b></div>
      <div><span>Gold / day (est.)</span><b class="gold">${money(r.gold, true)}</b></div>
      <div><span>Item ID</span><b>${r.id}</b></div>
    </div>
    ${S.lang !== 'en' && it ? `<div class="d-langs"><span>en</span><div>${esc(it[0])}</div></div>` : ''}
    <div class="d-links"><a href="https://www.wowhead.com/forever/item=${r.id}" target="_blank" rel="noopener">Item on Wowhead ↗</a><a href="#how" id="how-link">How these numbers work</a><a href="#${house().key}-item-${r.id}">Link to this item</a></div>`;
  showDrawer();
  if (push) sync();
}

/* ---------- mob drawer: the full loot table ---------- */
function confidence(m: MobView): string {
  if (m.flags & 4 && m.kills < 200) return `<span class="conf${m.kills >= 20 ? ' mid' : ''}"><i></i>New in Forever: drop rates from the ${fmtInt(m.kills)} corpses looted so far${m.kills < 20 ? ', still rough' : ''}</span>`;
  if (m.kills >= 200) return `<span class="conf hi"><i></i>Drop rates measured over ${fmtInt(m.kills)} corpses looted in Forever</span>`;
  if (m.kills >= 20) return `<span class="conf mid"><i></i>Drop rates partly measured in Forever (${fmtInt(m.kills)} corpses looted so far)</span>`;
  return `<span class="conf"><i></i>Drop rates from the original 1.12 tables${m.kills ? ` (${fmtInt(m.kills)} corpses looted in Forever so far)` : ''}${m.flags & 4 ? ', rates for this new mob still being collected' : ''}</span>`;
}

interface LootLine { id: number; pct: number; per: number; f: number; value: number; ah: number }
function lootRows(list: LootLine[]): string {
  return list.map((x) => {
    const r = itemRef(x.id);
    const tag = x.f & 1 ? '<span class="badge b-quest">Quest</span>'
      : x.f & 2 ? '<span class="badge b-dim" title="Listed as a drop by Forever databases, but nobody has recorded one yet, so the chance is unknown">rate?</span>'
        : x.f & 32 ? '<span class="badge b-dim" title="Measured from fewer than 10 looted corpses: a rough figure for now">rough</span>'
          : x.f & 16 ? '<span class="badge b-dim" title="In the 1.12 loot table, but none dropped from the corpses recorded in Forever: it may have been removed, so the chance shown is lowered to match">not seen in Forever</span>' : '';
    return `<div class="lr${x.value < 1 ? ' dim' : ''}" data-item="${x.id}">
      <span class="li">${icon(x.id, 22)}<b class="q-${r.q}">${esc(itemName(x.id))}</b>${tag}</span>
      <span>${pct(x.pct)}</span><span>${units(x.per * 100)}</span>
      <span>${r.sold ? fmtInt(r.sold) : '<span class="flat">—</span>'}</span>
      <span class="gold">${x.f & 1 ? '<span class="flat">—</span>' : money(x.value)}${x.f & 1 || x.ah ? '' : `<small>${S.items[x.id]?.[4] ? 'vendor' : 'no vendor price'}</small>`}</span></div>`;
  }).join('') || `<div class="lr sub"><span>No item matches.</span></div>`;
}

function renderLoot(m: MobView, p: PoolChunk[string]): string {
  const L = S.loot;
  const value = (list: PoolEntry[]): LootLine[] => list.map(([id, pc, per, f]) => {
    const e = f & 1 || pc < S.cut ? { total: 0, ah: 0 } : earn(id, per * 100);
    return { id, pct: pc, per, f, value: e.total, ah: e.ah };
  });
  let rows = value(p.l);
  const total = rows.length;
  const q = norm(L.q);
  if (q) rows = rows.filter((x) => norm(itemName(x.id)).includes(q) || norm(S.items[x.id]?.[0] ?? '').includes(q));
  const list = L.all || q ? rows : rows.filter((x) => x.value >= 1 || x.f & 1);
  list.sort(L.by === 'chance' ? (a, b) => b.pct - a.pct || b.value - a.value : (a, b) => b.value - a.value || b.pct - a.pct);
  const itemsValue = rows.reduce((s, x) => s + x.value, 0);
  const hidden = rows.length - list.length;
  const skins = value(p.s).sort((a, b) => b.value - a.value);
  const lh = `<div class="lh"><span>Item</span><span>Drop</span><span>Per 100</span><span>Sells / day</span><span>Earns</span></div>`;
  return `
    <div class="loot">${lh}
      ${lootRows(list)}
      ${hidden > 0 ? `<div class="lr sub"><span>+ ${fmtInt(hidden)} more items worth less than 1 copper per 100 kills (mostly rare world drops). <a href="#" data-lootall="1">Show every item</a></span></div>` : ''}
      <div class="lr total"><span class="li">Coin</span><span></span><span></span><span></span><span class="gold">${money(m.coin * 100)}</span></div>
      <div class="lr total"><span class="li">Total per 100 kills${q ? ' (matching items)' : ''}</span><span></span><span></span><span></span><span class="gold">${money(itemsValue + (q ? 0 : m.coin * 100))}</span></div>
    </div>
    <p class="d-note">${S.cut > 0 ? `Drops under ${pct(S.cut)} count nothing here: your <b>Min drop</b> setting. ` : ''}${fmtInt(total)} items in this mob's loot table. Drop chance is per kill; "Per 100" is how many you'd loot in 100 kills. Quest items only drop while you're on the quest. Units beyond what sells in a day are counted at vendor price.</p>
    ${skins.length ? `<h3 class="d-h">If you skin it (per 100 skins)</h3><div class="loot">${lh}${lootRows(skins)}
      <div class="lr total"><span class="li">Skinning adds per 100 kills</span><span></span><span></span><span></span><span class="gold">${money(m.skin100)}</span></div></div>
      <p class="d-note">${S.builtSkin ? 'Counted in this mob\'s gold above (Count skins in the gold is on).' : 'Not counted in the gold above: turn on <b>Count skins in the gold</b> under Filters to add it.'} A skin that also drops shares one day's sales with the drop.</p>` : ''}`;
}

/** The kills an hour behind a mob's gold an hour, for the hover text on that number. */
function paceTip(m: MobView): string {
  const own = 3600 / m.secs;
  return m.cap < own
    ? `${kphText(m.cap)} kills an hour: its spawns allow only that many (you could kill ${kphText(own)} at ${fmtInt(S.dps)} DPS)`
    : `${kphText(m.kph)} kills an hour at ${fmtInt(S.dps)} DPS, ${durText(m.secs)} a kill`;
}

/** Why a mob is flagged low confidence: one drop's price is far above its usual (median of the kept price history). */
function spikeNote(m: MobView): string {
  if (!m.spike) return '';
  const [times, item] = m.spike;
  const r = itemRef(item);
  const seen = r.sp.filter((x): x is number => x !== null).sort((a, b) => a - b);
  const usual = seen[seen.length >> 1] ?? 0;
  return `<p class="d-note risk-note">⚠ <b>Low confidence.</b> At today's prices this mob is worth ${times}× what it is at its drops' usual prices, mostly because <b>${esc(itemName(item))}</b> sells for ${r.price ? moneyText(r.price) : '—'} now against ${usual ? moneyText(usual) : '—'} usually (the median of the last ${fmtInt(r.sp.length)} hourly prices). If that price falls back, so does this mob's gold an hour.</p>`;
}

function spawnNote(m: MobView): string {
  if (!m.cap) return '<p class="d-note">Nobody has recorded where it spawns, so it has no gold an hour.</p>';
  let supply: string;
  if (m.kind === 'd') supply = `${kphText(m.live)} in each run, and you can enter ${RESETS_PER_HOUR} instances an hour`;
  else if (m.kind === 'r') supply = `${kphText(m.live)} each ${durText((LOCKOUT_HOURS[m.place] ?? RAID_LOCKOUT) * 3600)} lockout`;
  else {
    const up = m.live < m.spawns - 0.5 ? `${fmtInt(m.spawns)} spawn points, ${kphText(m.live)} up at once` : `${fmtInt(m.live)} up at once`;
    supply = `${up}, respawning in ${m.respawn ? `about ${durText(m.respawn)}` : `an unknown time (counted as ${durText(ASSUMED_RESPAWN)})`}`;
    if (layered(m.kind) && S.hops) supply += `, plus ${kphText(m.live)} fresh on each of your ${S.hops} layer hop${S.hops === 1 ? '' : 's'} an hour (every layer has its own spawns)`;
  }
  const own = 3600 / m.secs;
  const pace = `At ${fmtInt(S.dps)} DPS a kill takes ${durText(m.secs)}: ${durText(m.hp / S.dps)} for its ${fmtInt(m.hp)} health${m.m[15] ? '' : ' (typical for its level; 1.12 has none)'}${m.gap ? `, ${durText(m.gap / RUN_SPEED)} to run about ${fmtInt(m.gap)} yards to the next spawn` : ''} and ${LOOT_SECS} s to loot, so you could kill ${kphText(own)} an hour`;
  const limit = m.cap < own ? `${pace}, but its spawns allow only <b>${kphText(m.cap)}</b>` : `${pace}, and its spawns allow up to ${kphText(m.cap)}`;
  return `<div class="d-price">${money(m.perHour)}<span class="d-chg flat">per hour</span></div>
    <p class="d-note">${supply}. ${limit}: ${kphText(m.kph)} kills × ${moneyText(m.per100 / 100)} a kill. Health, respawn timers, spawn spacing and pools are from the 1.12 tables; Forever may differ, crowded areas respawn faster, and pulling several at once kills faster.</p>`;
}

async function openMob(id: number, push = true): Promise<void> {
  const m = S.mobRows.find((x) => x.id === id);
  if (!m) return closeItem();
  if (S.mob !== m.id) S.loot = { all: false, by: 'value', q: '' };
  S.mob = m.id;
  S.item = 0;
  const local = mobName(m.m);
  $('#drawer').innerHTML = `
    <button class="close" id="close" aria-label="Close">✕</button>
    <div class="d-head"><div><div class="d-name">${esc(local)}${rankBadge(m.rank)}</div><div class="d-sub">${esc(m.place)} (${esc(KINDS[m.kind])}) · level ${lvlText(m.min, m.max, m.flags)} · ${m.spawns ? `${fmtInt(m.spawns)} spawns` : 'spawns unknown'}${local !== m.name ? ` · ${esc(m.name)}` : ''}</div></div></div>
    <div class="d-price">${money(m.per100)}<span class="d-chg flat">per 100 kills${S.builtSkin && m.skin100 ? ', skins included' : ''}</span></div>
    <p class="d-note">On ${houseLabel()}, at today's prices. ${Math.round(m.ahShare * 100)}% comes from auction house sales.${m.flags & 1 ? ' Faction NPC: only the other faction can kill it.' : ''}${m.flags & 2 ? ' Only spawns during a world event.' : ''}</p>
    ${spikeNote(m)}
    ${spawnNote(m)}
    ${confidence(m)}
    <h3 class="d-h">Full loot table <span class="tools">
      <input id="loot-q" type="search" placeholder="Filter items…" value="${esc(S.loot.q)}">
      <span class="seg"><button data-lootby="value" aria-pressed="${S.loot.by === 'value'}">By value</button><button data-lootby="chance" aria-pressed="${S.loot.by === 'chance'}">By chance</button></span>
      <span class="seg"><button data-lootall="0" aria-pressed="${!S.loot.all}">Worth something</button><button data-lootall="1" aria-pressed="${S.loot.all}">Every item</button></span>
    </span></h3>
    <div id="loot"><div class="loading">Loading every item this mob drops…</div></div>
    <div class="d-links"><a href="https://www.wowhead.com/forever/npc=${m.id}" target="_blank" rel="noopener">Map and loot on Wowhead ↗</a><a href="#${house().key}-mob-${m.id}">Link to this mob</a></div>`;
  showDrawer();
  if (push) sync();
  const p = await pool(m.id).catch(() => null);
  if (S.mob !== m.id) return;
  $('#loot').innerHTML = p ? renderLoot(m, p) : '<p class="d-note">Couldn\'t load the loot table. Try again in a minute.</p>';
}
async function refreshLoot(): Promise<void> {
  const m = S.mobRows.find((x) => x.id === S.mob);
  if (!m) return;
  $('#loot').innerHTML = renderLoot(m, await pool(m.id));
  document.querySelectorAll<HTMLElement>('[data-lootby]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lootby === S.loot.by)));
  document.querySelectorAll<HTMLElement>('.tools [data-lootall]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.lootall === '1') === S.loot.all)));
}

function showDrawer(): void {
  const d = $('#drawer');
  d.classList.add('on');
  d.setAttribute('aria-hidden', 'false');
  $('#scrim').classList.add('on');
}
function closeItem(): void {
  S.mob = 0;
  S.item = 0;
  const d = $('#drawer');
  d.classList.remove('on');
  d.setAttribute('aria-hidden', 'true');
  $('#scrim').classList.remove('on');
  sync();
}

/* ---------- state: the view in the URL hash, preferences in local storage ---------- */
/** #us-110, #us-110-items, #us-110-mob-1837, #us-110-item-2589 */
function hashFor(): string {
  if (!S.house) return '';
  const k = S.house.key;
  return S.mob ? `${k}-mob-${S.mob}` : S.item ? `${k}-item-${S.item}` : S.view === 'items' ? `${k}-items` : k;
}
function parseHash(h: string): { house: string; view?: 'items'; mob?: number; item?: number } | null {
  const m = /^([a-z]+-\d+)(?:-(items|mob-(\d+)|item-(\d+)))?$/.exec(h.replace(/^#/, ''));
  if (!m?.[1]) return null;
  return { house: m[1], ...(m[2] === 'items' || m[4] ? { view: 'items' as const } : {}), ...(m[3] ? { mob: +m[3] } : {}), ...(m[4] ? { item: +m[4] } : {}) };
}
let lastHash = '';
function sync(): void {
  const h = hashFor();
  if (h && h !== location.hash.slice(1)) {
    lastHash = h;
    history.replaceState(null, '', `#${h}`);
  }
  save();
}
interface Saved { h?: string; lang?: string; f?: string[]; mf?: string[]; v?: string; d?: number; c?: number; ly?: number }
function save(): void {
  try {
    const s: Saved = { h: S.house?.key, lang: S.lang, f: [...S.filters], mf: [...S.mfilters], v: S.view, d: S.dps, c: S.cut, ly: S.hops };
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
  S.sort = null;
  S.msort = null;
  renderFilters();
  renderTable();
  sync();
}
function toggle(set: Set<string>, id: string): void {
  if (set.has(id)) set.delete(id);
  else set.add(id);
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const target = e.target as Element | null;
  const t = target?.closest<HTMLElement>('[data-item],[data-mob],[data-view],[data-filter],[data-unfilter],[data-mfilter],[data-unmfilter],[data-sort],[data-region],[data-faction],[data-lootall],[data-lootby],[data-mobsearch],#add,#clear,#more,#close,#scrim,#how-link');
  if (S.menu && !target?.closest('#menu, #add')) {
    S.menu = false;
    renderFilters();
  }
  if (!t) return;
  const d = t.dataset;
  if (t.id === 'close' || t.id === 'scrim' || t.id === 'how-link') return closeItem();
  if (t.id === 'more') { S.limit += PAGE; return renderTable(); }
  if (t.id === 'add') { S.menu = !S.menu; return renderFilters(); }
  if (t.id === 'clear') { (S.view === 'mobs' ? S.mfilters : S.filters).clear(); return refilter(); }
  if (d.lootall) { e.preventDefault(); S.loot.all = d.lootall === '1'; return void refreshLoot(); }
  if (d.lootby) { S.loot.by = d.lootby === 'chance' ? 'chance' : 'value'; return void refreshLoot(); }
  if (d.mobsearch !== undefined) {
    e.preventDefault();
    S.view = 'mobs';
    S.q = d.mobsearch;
    $<HTMLInputElement>('#q').value = S.q;
    S.mfilters.clear();
    closeItem();
    return refilter();
  }
  if (d.view) { S.view = d.view === 'items' ? 'items' : 'mobs'; S.menu = false; return refilter(); }
  if (d.mfilter) { toggle(S.mfilters, d.mfilter); return refilter(); }
  if (d.unmfilter) { S.mfilters.delete(d.unmfilter); return refilter(); }
  if (d.mob) return void openMob(+d.mob);
  if (d.filter) { toggle(S.filters, d.filter); return refilter(); }
  if (d.unfilter) { S.filters.delete(d.unfilter); return refilter(); }
  if (d.item) return openItem(+d.item);
  if (d.region) return switchHouse({ region: d.region });
  if (d.faction) return switchHouse({ faction: d.faction as Meta['houses'][number]['faction'] });
  if (d.sort) {
    const k = d.sort;
    if (S.view === 'mobs') {
      const cur = S.msort ?? MOB_SORT;
      S.msort = cur[0] === k ? [k, -cur[1]] : [k, k === 'name' || k === 'respawn' ? 1 : -1];
    } else {
      const cur = S.sort ?? defaultSort();
      S.sort = cur[0] === k ? [k, -cur[1]] : [k, k === 'name' || k === 'supply' ? 1 : -1];
    }
    renderTable();
  }
});
document.addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  if (t.id === 'ruleset') switchHouse({ ruleset: t.value });
  if (t.id === 'hops' && LAYER_HOPS.includes(+t.value)) {
    S.hops = +t.value;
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
/** Apply a new cutoff everywhere: item sources, mob values (after loading every loot table) and an open drawer. */
function setCut(c: number): void {
  if (c === S.cut) return;
  S.cut = c;
  save();
  if (!S.meta || !S.data) return;
  buildRows();
  buildMobRows();
  renderTable();
  if (S.mob) void refreshLoot();
  if (c > 0 && !S.allPools)
    void loadAllPools().then(() => { buildMobRows(); renderTable(); if (S.mob) void openMob(S.mob, false); }, () => {
      $('#hint').innerHTML += ' <b>Couldn\'t load the loot tables for Min drop: try again in a minute.</b>';
    });
}
document.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'loot-q') {
    clearTimeout(lootTyping);
    lootTyping = setTimeout(() => { S.loot.q = t.value.trim(); void refreshLoot(); }, 120);
    return;
  }
  if (t.id === 'dps') {
    clearTimeout(dpsTyping);
    dpsTyping = setTimeout(() => {
      const d = parseFloat(t.value);
      if (!Number.isFinite(d) || d < 1 || d === S.dps) return;
      S.dps = Math.min(100000, d);
      save();
      buildMobRows();
      renderTable();
      if (S.mob) void openMob(S.mob, false);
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
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (S.menu) { S.menu = false; renderFilters(); return; }
    if (S.item || S.mob) closeItem();
  }
  if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
    e.preventDefault();
    $('#q').focus();
  }
});
// Following a "Link to this mob/item" or the back button: open what the hash names.
window.addEventListener('hashchange', () => {
  const h = location.hash.slice(1);
  if (h === lastHash || h === 'how' || !S.meta) return;
  const p = parseHash(h);
  if (!p) return;
  lastHash = h;
  S.view = p.view ?? S.view;
  S.mob = p.mob ?? 0;
  S.item = p.item ?? 0;
  if (p.house !== S.house?.key && meta().houses.some((x) => x.key === p.house)) void loadHouse(p.house);
  else renderAll();
});

/* ---------- boot ---------- */
void (async function boot() {
  const saved = load();
  const link = parseHash(location.hash);
  const browser = (navigator.language || 'en').toLowerCase();
  const guess = browser.startsWith('zh-tw') || browser.startsWith('zh-hk') ? 'tw' : browser.slice(0, 2);
  S.lang = isLang(saved.lang) ? saved.lang : isLang(guess) ? guess : 'en';
  if (Array.isArray(saved.f)) S.filters = new Set(saved.f.filter((x) => typeof x === 'string'));
  if (Array.isArray(saved.mf)) S.mfilters = new Set(saved.mf.filter((x) => x in MOB_FILTERS));
  if (typeof saved.d === 'number' && saved.d >= 1) S.dps = saved.d;
  $<HTMLInputElement>('#dps').value = String(S.dps);
  if (typeof saved.ly === 'number' && LAYER_HOPS.includes(saved.ly)) S.hops = saved.ly;
  if (typeof saved.c === 'number') S.cut = cutOf(saved.c);
  $<HTMLInputElement>('#cut').value = S.cut ? String(S.cut) : '';
  S.view = link?.view ?? (saved.v === 'items' ? 'items' : 'mobs');
  S.mob = link?.mob ?? 0;
  S.item = link?.item ?? 0;
  try {
    const [m, v] = await Promise.all([get<Meta>('data/meta.json'), get<Version>('data/loot/version.json')]);
    S.meta = m;
    S.version = v;
    for (const c of m.categories) S.cats[c.key] = c;
    const [items, mobs, icons] = await Promise.all([
      get<Items>('data/loot/items.json'), get<MobRow[]>('data/loot/mobs.json'), get<Icons>('data/icons.json').catch(() => S.icons), loadLang(S.lang),
    ]);
    S.items = items;
    S.mobs = mobs;
    S.icons = icons;
    S.mobById = new Map(mobs.map((x) => [x[0], x]));
    learnTypical();
    const want = link?.house ?? saved.h ?? m.houses[0]?.key ?? '';
    await loadHouse(m.houses.some((h) => h.key === want) ? want : (m.houses[0]?.key ?? ''));
  } catch (err) {
    $('#status').innerHTML = `<span class="pulse stale"></span>Couldn't load the market data. Try again in a minute.`;
    console.error(err);
  }
})();
