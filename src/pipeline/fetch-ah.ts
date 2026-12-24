// Hourly: reads every WoW Forever auction house from the Blizzard API and writes
//   public/data/meta.json      the houses, their ruleset/faction and when each was read
//   public/data/h/<key>.json   per house: every item's market price, 24h change, sales, stock, 48h history, and
//                              every mob's gold per 100 kills at this house's prices
// State between runs (the previous snapshot and the 48h history) lives in state/<key>/.
//
// Env: REGIONS=us,eu (default); BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET unless a proxy adds the credentials.
// Blizzard API for Forever: namespace dynamic-forever-{region}; auctions hang off a ruleset (every ruleset lists the
// same houses, so ruleset 1 is enough):
//   /data/wow/ruleset/1/auctions/                    house index (trailing slash required)
//   /data/wow/ruleset/1/auctions/{house}             item auctions
//   /data/wow/ruleset/1/auctions/{house}/commodities stackable goods
import fs from 'node:fs';
import path from 'node:path';
import type { Category, Faction, House, HouseFile, Items, MarketRow, Meta, MobRow, MobValue, PoolChunk, PoolEntry, Version } from '../shared/types.d.ts';
import { api, token } from './lib/blizzard.ts';
import { OUT, STATE, logger, readJson, writeJson } from './lib/util.ts';

const REGIONS = (process.env.REGIONS ?? 'us,eu').split(',').map((s) => s.trim()).filter(Boolean);
const POINTS = 48; // hourly points kept for charts
const FLOW_WINDOW = 24 * 3600; // sales are summed over the last 24h
const AH_CUT = 0.95;
const log = logger('ah');

// Blizzard numbers the houses but doesn't say which ruleset each belongs to. Three houses per faction/ruleset group;
// this is our best inference. Faction comes from the house's own name.
const GROUPS: Record<number, [string, string]> = {
  110: ['A', 'PvP'], 111: ['B', 'Normal'], 112: ['C', '?'], 113: ['A', 'PvP'], 114: ['B', 'Normal'], 115: ['C', '?'],
  116: ['A', 'PvP'], 117: ['B', 'Normal'], 118: ['C', '?'], 119: ['D', 'Roleplay'], 120: ['D', 'Roleplay'],
  121: ['D', 'Roleplay'], 123: ['E', 'Roleplay PvP'], 124: ['E', 'Roleplay PvP'], 125: ['E', 'Roleplay PvP'],
};
const FACTIONS: Faction[] = ['alliance', 'horde', 'neutral'];
const factionOf = (name: string, id: number): Faction =>
  /alliance/i.test(name) ? 'alliance' : /horde/i.test(name) ? 'horde' : /blackwater|neutral|goblin/i.test(name) ? 'neutral'
    : (FACTIONS[(((id - 110) % 3) + 3) % 3] ?? 'neutral');

interface Auction { id: number; item: { id: number }; quantity?: number; unit_price?: number; buyout?: number; time_left?: string }
interface AuctionsBody { auctions?: Auction[] }
interface IndexBody { auctions?: { id: number; name: string }[] }

/** auction id -> [item, quantity, unit price (copper; 0 for bid-only), 1 if about to expire] */
type Snapshot = Map<number, [number, number, number, number]>;
interface Price { price: number; min: number; qty: number }
/** Per item: [prices, listed, sold, gold] per point. */
type ItemHistory = [(number | null)[], number[], number[], number[]];
interface History { ts: number[]; items: Record<string, ItemHistory>; gone: Record<string, number>; first?: number }

function snapshot(lists: (Auction[] | undefined)[]): Snapshot {
  const a: Snapshot = new Map();
  for (const list of lists)
    for (const x of list ?? []) {
      const qty = x.quantity ?? 1;
      const unit = x.unit_price ?? (x.buyout ? x.buyout / qty : 0);
      a.set(x.id, [x.item.id, qty, unit, x.time_left === 'SHORT' ? 1 : 0]);
    }
  return a;
}

/** Per item: market price (average of the cheapest 15% of units), cheapest, units listed. */
function prices(snap: Snapshot): Map<number, Price> {
  const by = new Map<number, [number, number][]>();
  for (const [item, qty, unit] of snap.values()) {
    if (!unit) continue;
    let l = by.get(item);
    if (!l) by.set(item, (l = []));
    l.push([unit, qty]);
  }
  const out = new Map<number, Price>();
  for (const [item, list] of by) {
    list.sort((x, y) => x[0] - y[0]);
    const units = list.reduce((s, x) => s + x[1], 0);
    const want = Math.max(1, Math.ceil(units * 0.15));
    let sum = 0, n = 0;
    for (const [unit, qty] of list) {
      const take = Math.min(qty, want - n);
      sum += take * unit;
      n += take;
      if (n >= want) break;
    }
    out.set(item, { price: Math.round(sum / n), min: Math.round(list[0]?.[0] ?? 0), qty: units });
  }
  return out;
}

/**
 * What sold between two snapshots. Stacks that shrank were bought. The auction house sells the cheapest units first,
 * so a listing that vanished at or below the cheapest remaining offer was bought; above it, it was cancelled.
 * Listings about to expire that vanished don't count.
 */
function sales(prev: Snapshot, cur: Snapshot, curPrices: Map<number, Price>): Map<number, [number, number]> {
  const sold = new Map<number, [number, number]>();
  const add = (item: number, qty: number, unit: number): void => {
    const s = sold.get(item) ?? [0, 0];
    s[0] += qty;
    s[1] += qty * unit;
    sold.set(item, s);
  };
  for (const [id, [item, qty, unit, short]] of prev) {
    const now = cur.get(id);
    if (now) {
      if (now[1] < qty && unit) add(item, qty - now[1], unit);
      continue;
    }
    if (!unit) continue;
    const cheapest = curPrices.get(item)?.min;
    if (short && !(cheapest && unit < cheapest)) continue;
    if (cheapest === undefined || unit <= cheapest) add(item, qty, unit);
  }
  return sold;
}

/* ---------- loot (for mob values) ---------- */
const lootDir = path.join(OUT, 'loot');
const items = readJson<Items>(path.join(lootDir, 'items.json'), {});
const mobs = readJson<MobRow[]>(path.join(lootDir, 'mobs.json'), []);
const version = readJson<Version | null>(path.join(lootDir, 'version.json'), null);
if (!version || !mobs.length) throw new Error('no loot tables in public/data/loot: run npm run loot first');
const pools: PoolChunk = {};
for (let i = 0; i < version.pools; i++) Object.assign(pools, readJson<PoolChunk>(path.join(lootDir, `pool/${i}.json`), {}));

/** Gold per 100 kills of every mob at this house's prices (the same formula as the site's mob drawer). */
type PriceRow = { price: number | null; usual: number | null; sold: number; gold: number };
/** A mob is flagged when today's prices make it worth this many times its value at usual prices. */
const SPIKE = 1.5;
/** A mob is also flagged when at least THIN_SHARE of its gold is drops that sell fewer than THIN_SOLD a day. */
const THIN_SOLD = 20;
const THIN_SHARE = 0.5;
const median = (a: number[]): number | null => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1]! : null);

function mobValues(rowById: Map<number, PriceRow>, spikes: Record<string, [number, number]>, thin: Record<string, [number, number]>): MobValue[] {
  const earn = (id: number, units: number, usual = false): [number, number] => {
    const r = rowById.get(id);
    const it = items[id];
    const sell = it?.[4] ?? 0;
    const price = usual ? r?.usual : r?.price;
    // Vendors sell it without limit: nobody pays more on the AH. Grey junk is only good for the vendor: the odd listing at
    // a hundred times its price comes and goes without a buyer. Otherwise count what units really sold for
    // (gold traded / units sold), never above today's market price: one silly listing can't inflate it.
    if (!r?.price || !price || r.sold < 5 || it?.[5] === 'v' || it?.[1] === 'P') return [units * sell, 0];
    // Whichever pays more: a vendor beats the AH when the price after its cut is lower.
    const unit = Math.min(price, r.gold / r.sold) * AH_CUT;
    if (unit <= sell) return [units * sell, 0];
    const onAh = Math.min(units, r.sold);
    const ah = onAh * unit;
    return [ah + (units - onAh) * sell, ah];
  };
  // The same loot table at each drop's usual price: when today's value is far above it, a price spike is behind it.
  const usualCheck = (id: number, l: PoolEntry[], coin: number, now: number): void => {
    let usual = coin, culprit = 0, most = 0;
    for (const [item, , perKill, f] of l) {
      if (f & 1 || !perKill) continue;
      const [a] = earn(item, perKill * 100), [b] = earn(item, perKill * 100, true);
      usual += b;
      if (a - b > most) [most, culprit] = [a - b, item];
    }
    if (usual > 0 && now / usual >= SPIKE && culprit) spikes[id] = [Math.round((now / usual) * 10) / 10, culprit];
  };
  // Units per 100 kills of each item, with its chance (best of loot and skin) for the drops column.
  const units = (lists: PoolEntry[][]): Map<number, [number, number]> => {
    const u = new Map<number, [number, number]>();
    for (const list of lists) for (const [id, chance, perKill, f] of list) {
      if (f & 1 || !perKill) continue; // quest-only drops don't sell
      const [n, c] = u.get(id) ?? [0, 0];
      u.set(id, [n + perKill * 100, Math.max(c, chance)]);
    }
    return u;
  };
  const worth = (u: Map<number, [number, number]>): [number, number, [number, number][]] => {
    let v = 0, ah = 0;
    const top: [number, number, number][] = [];
    for (const [id, [n, chance]] of u) {
      const [x, a] = earn(id, n);
      v += x;
      ah += a;
      if (a > 0) top.push([a, id, chance]);
    }
    top.sort((x, y) => y[0] - x[0]);
    return [v, ah, top.slice(0, 3).map((t): [number, number] => [t[1], t[2]])];
  };
  return mobs.map((m): MobValue => {
    const p = pools[m[0]];
    const coin = m[8] * 100;
    const lu = units([p?.l ?? []]);
    const [v, ah, top] = worth(lu);
    usualCheck(m[0], p?.l ?? [], coin, coin + v);
    // Thin market: most of the gold is drops that barely sell, so it can't really be turned into gold.
    let slow = 0, culprit = 0, most = 0;
    for (const [id, [n]] of lu) {
      if ((rowById.get(id)?.sold ?? 0) >= THIN_SOLD) continue;
      const [, a] = earn(id, n);
      slow += a;
      if (a > most) [most, culprit] = [a, id];
    }
    if (culprit && slow / (coin + v) >= THIN_SHARE) thin[m[0]] = [Math.round((slow / (coin + v)) * 100), culprit];
    const base: MobValue = [m[0], Math.round(coin + v), Math.round(ah), top];
    if (!p?.s.length) return base;
    // Skinning every corpse: value loot and skins together, so a skin that also drops shares one day's sales.
    const [vs, ahs, tops] = worth(units([p.l, p.s]));
    return [...base, Math.round(vs - v), Math.round(ahs - ah), tops];
  });
}

/* ---------- one house ---------- */
async function house(tok: string, region: string, h: { id: number; name: string }): Promise<House | null> {
  const key = `${region}-${h.id}`;
  const dir = path.join(STATE, key);
  const res = await api<AuctionsBody>(tok, region, `/data/wow/ruleset/1/auctions/${h.id}`);
  if (!res?.body.auctions) return null; // some houses have no auctions
  const com = await api<AuctionsBody>(tok, region, `/data/wow/ruleset/1/auctions/${h.id}/commodities`).catch(() => null);
  const ts = Math.floor(Math.max(res.modified, com?.modified ?? 0) / 1000);
  const cur = snapshot([res.body.auctions, com?.body.auctions]);
  const curPrices = prices(cur);

  const hist = readJson<History>(path.join(dir, 'hist.json.gz'), { ts: [], items: {}, gone: {} });
  const prevRaw = readJson<{ ts: number; a: [number, number, number, number, number][] } | null>(path.join(dir, 'prev.json.gz'), null);
  const isNew = !hist.ts.length || ts > (hist.ts.at(-1) ?? 0);
  if (isNew) {
    const prev: Snapshot | null = prevRaw ? new Map(prevRaw.a.map(([id, ...v]) => [id, v as [number, number, number, number]])) : null;
    const sold = prev ? sales(prev, cur, curPrices) : new Map<number, [number, number]>();
    hist.ts.push(ts);
    const n = hist.ts.length;
    const ids = new Set([...Object.keys(hist.items).map(Number), ...curPrices.keys()]);
    for (const id of ids) {
      const e = (hist.items[id] ??= [Array<null>(n - 1).fill(null), Array<number>(n - 1).fill(0), Array<number>(n - 1).fill(0), Array<number>(n - 1).fill(0)]);
      const p = curPrices.get(id), s = sold.get(id);
      e[0].push(p ? p.price : null);
      e[1].push(p ? p.qty : 0);
      e[2].push(s ? s[0] : 0);
      e[3].push(s ? Math.round(s[1]) : 0);
      const before = e[0][n - 2];
      if (p) delete hist.gone[id];
      else if (before !== null && before !== undefined) hist.gone[id] = hist.ts[n - 2] ?? ts;
    }
    if (!prev) hist.first = ts; // sales only count from the second snapshot on
    const drop = Math.max(0, hist.ts.length - POINTS);
    if (drop) {
      hist.ts.splice(0, drop);
      for (const [id, e] of Object.entries(hist.items)) {
        for (const a of e) a.splice(0, drop);
        if (e[1].every((q) => !q) && e[2].every((s) => !s)) delete hist.items[id];
      }
    }
    writeJson(path.join(dir, 'hist.json.gz'), hist);
    writeJson(path.join(dir, 'prev.json.gz'), { ts, a: [...cur].map(([id, v]) => [id, ...v]) });
  }

  // Flows over the last 24h (needs two snapshots).
  const T = hist.ts, n = T.length;
  const at = (i: number): number => T[i] ?? 0;
  let lo = n - 1;
  while (lo > 0 && at(n - 1) - at(lo - 1) <= FLOW_WINDOW) lo--;
  const firstFlow = Math.max(lo, 1, T.indexOf(hist.first ?? -1) + 1 || 1);
  const span = n > firstFlow ? at(n - 1) - at(firstFlow - 1) : 0;
  const scale = span ? 86400 / span : 0;
  let ref = 0; // the point closest to 24h ago
  for (let i = 0; i < n; i++) if (Math.abs(at(n - 1) - at(i) - 86400) < Math.abs(at(n - 1) - at(ref) - 86400)) ref = i;

  const rows: MarketRow[] = [];
  for (const [id, [p, q, s, g]] of Object.entries(hist.items)) {
    let soldN = 0, goldN = 0;
    for (let i = firstFlow; i < n; i++) {
      soldN += s[i] ?? 0;
      goldN += g[i] ?? 0;
    }
    const now = curPrices.get(+id);
    const refP = ref < n - 1 ? (p[ref] ?? null) : null;
    rows.push([
      +id, now ? now.price : null, now ? now.min : null, now ? now.qty : 0,
      now && refP ? +(((now.price - refP) / refP) * 100).toFixed(1) : null,
      Math.round(soldN * scale), Math.round(goldN * scale), p, q, hist.gone[id] ?? null,
    ]);
  }
  // An item's usual price: the median of its kept hourly prices (needs a day of them, or there's nothing to compare).
  const rowById = new Map(rows.map((r): [number, PriceRow] => {
    const seen = r[7].filter((x): x is number => x !== null);
    return [r[0], { price: r[1], usual: seen.length >= 24 ? median(seen) : r[1], sold: r[5], gold: r[6] }];
  }));
  const spikes: Record<string, [number, number]> = {};
  const thin: Record<string, [number, number]> = {};
  const mobs = mobValues(rowById, spikes, thin);
  const out: HouseFile = { ts: at(n - 1), refTs: at(ref), flowHours: Math.round(span / 3600), spark: T, rows, mobs, spikes, thin, loot: version!.hash };
  writeJson(path.join(OUT, 'h', `${key}.json`), out);
  const [group, ruleset] = GROUPS[h.id] ?? ['?', '?'];
  log(`${key} ${h.name}: ${cur.size} auctions, ${curPrices.size} items, ${n} points, ${out.flowHours}h of sales${isNew ? '' : ' (no new data)'}`);
  return { key, region, id: h.id, faction: factionOf(h.name, h.id), group, ruleset, ts: out.ts, items: curPrices.size };
}

/* ---------- main ---------- */
const tok = await token();
const metaFile = path.join(OUT, 'meta.json');
const old = readJson<Meta | null>(metaFile, null);
const houses: House[] = [];
let failed = 0;
for (const region of REGIONS) {
  const idx = await api<IndexBody>(tok, region, '/data/wow/ruleset/1/auctions/');
  const list = idx?.body.auctions ?? [];
  log(`${region}: ${list.length} auction houses`);
  for (const h of list) {
    try {
      const r = await house(tok, region, h);
      if (r) houses.push(r);
    } catch (e) {
      failed++;
      console.error(`[ah] ${region}-${h.id} failed:`, e instanceof Error ? e.message : e);
      const keep = old?.houses.find((x) => x.key === `${region}-${h.id}`);
      if (keep && fs.existsSync(path.join(OUT, 'h', `${keep.key}.json`))) houses.push(keep);
    }
  }
}
if (!houses.length) throw new Error('no auction house could be read');
houses.sort((a, b) => a.region.localeCompare(b.region) || a.id - b.id);
const categories = readJson<Category[]>(path.join(lootDir, 'categories.json'), []);
const meta: Meta = { generated: Math.floor(Date.now() / 1000), houses, categories, loot: { build: version.build, hash: version.hash, kills: version.forever.kills } };
writeJson(metaFile, meta);
log(`wrote ${houses.length} houses${failed ? `, ${failed} failed` : ''}`);
