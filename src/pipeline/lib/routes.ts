// Herbing and mining routes: the best closed loop through a zone's herb or ore nodes, for a character's skill, travel
// speed and fall setting, valued at reference prices. Pure computation: npm run pipeline -- routes works out every zone's loops with it
// ahead of time (src/pipeline/routes.ts).
//
// A loop is a line past the zone's clusters, ridden over and over. The minimap shows which spots in sight of it have a node
// up, and only those are ridden to: off the line, gather (an ore vein takes several swings, each with its own loot), remount
// and on. The line runs over terrain paths (public/data/paths, ground and swim yards) from stop to stop, a few of the spots;
// a node worth less than its time is left. How many an hour finds is src/web/picks.ts: a node's pools keep a share of their
// spots up (public/data/nodes.json), and a picked one comes back after its respawn anywhere in its pool, in sight or not.
// Mobs cost time: riding past them (the seconds the paths file gives each leg: fights
// worked out at its reference damage a second), and fighting the ones in reach of a site when stopping there (their
// health at the character's damage a second, elites the same; a site where that pull would overwhelm the gatherer is skipped).
//
// Layering: every layer has its own copy of the nodes, so after a layer swap every pool is full again; a swap is free (you
// ride on while it goes through).
import { found, hourOf, type Patch } from '../../web/picks.ts';
import type { NodesFile, PathsFile } from '../../shared/types.d.ts';

/** Raise it when a change here, in routes.ts or in picks.ts gives other loops: every zone is then worked out again. A change
 *  that gives the same loops, such as a new name, leaves it alone. */
export const ROUTE_VERSION = 1;

export interface RouteSettings {
  /** herb nodes or ore veins */
  kind: 'h' | 'o';
  /** herbalism or mining skill */
  skill: number;
  /** riding speed, yards a second (7 on foot, 9.8 travel form, 11.2 mount, 14 epic mount) */
  speed: number;
  /** which of the paths file's fall settings to use */
  fall: number;
  /** seconds one gather (one swing at a vein) takes, and getting back on the mount after a stop (0 on foot) */
  gatherSecs: number;
  remountSecs: number;
  /** damage a second, for the mobs fought at a stop */
  dps: number;
  /** layer swaps an hour (0: no layering) */
  hops: number;
}

export interface RouteInput {
  zone: NodesFile['zones'][string];
  types: NodesFile['types'];
  paths: PathsFile;
  /** the zone's leg lines, to draw the route (without them the route's lines are empty) */
  shapes?: number[][];
  /** what one unit of an item earns, in copper (0: nothing) */
  valueOf: (item: number) => number;
  /** lines to start from as well (site indices, as Route.order): ones found for nearby settings, so a setting that can ride
   *  them never ends up with a worse one */
  tries?: number[][];
  /** kept between calls for a zone: the ways between its sites and what's seen from them, by travel settings and sites */
  ways?: Map<string, Ways>;
}

/** Between a zone's usable sites: the seconds it takes, the way there (per site it starts from, each zone site's one before),
 *  and per pair the sites seen on the way with the seconds it takes to turn off for them. */
export interface Ways { secs: Float64Array[]; prev: Int32Array[]; seen: Map<number, [number, number][]> }

export interface Route {
  /** the line's stops, as site indices (into the zone's sites), in riding order; it closes back to the first */
  order: number[];
  /** the sites in sight of it that are ridden to when a node is up */
  seen: number[];
  lapSecs: number;
  rideSecs: number;
  /** what an hour earns (copper) */
  perHour: number;
  /** health of the mobs fought on the way a lap (in rideSecs at the paths file's reference damage a second, which the
   *  settings' dps should match) */
  roadHp: number;
  /** per pool of a node: [node, how many it keeps up, the share of its spots in sight, health of the mobs fought at one of its
   *  nodes, seconds it takes to turn off for one] */
  pools: [number, number, number, number, number][];
  /** the loop to draw and animate, stop by stop in riding order: the site, the seconds spent on average
   *  on what's up along the way to the next (turning off, gathering, remounting), then the line ridden to the next stop (x, y pairs in hundredths of a
   *  percent of the zone map) and the seconds that ride takes */
  legs: { site: number; stop: number; line: number[]; secs: number }[];
}

const SWIM = 4.72; // yards a second
const RESPAWN = 300; // seconds, the usual herb timer
export const SIGHT = 100; // yards: how far off the minimap shows a node (GatherMate2's tracking distance)

/** A pool of one kind of node: how many it keeps up, respawn seconds, what a node of it earns. */
interface Pool { type: number; up: number; respawn: number; value: number }
/** A site: its chance of a node up from each of the pools it's in, the seconds that takes when it is, and what a visit earns
 *  with every pool full; the health of the mobs in reach. */
interface Site { i: number; nodes: { pool: number; chance: number; secs: number }[]; value: number; hp: number }

/** The best loop for these settings, or null when no herb in the zone is gatherable. */
export function bestRoute(input: RouteInput, s: RouteSettings): Route | null {
  const { zone, types, paths, valueOf } = input;
  const legs = paths.legs[s.fall] ?? paths.legs[0] ?? {};

  // The pools, and each site's chance of a node from them: the node's share up, split among the nodes the site can be. A
  // pool's nodes also come up at spots that can't be on a loop.
  const pools: Pool[] = [], poolNo = new Map<string, number>(), nth = new Map<number, number>(), sites: Site[] = [];
  zone.sites.forEach(([, , ids], i) => {
    const nodes: Site['nodes'] = [], [fightHp, overwhelms] = paths.fight?.[i] ?? [0, 0]; // stopping brings the mobs in reach
    let value = 0;
    for (const id of ids) {
      const k = nth.get(id) ?? 0, t = types[id];
      nth.set(id, k + 1);
      if (!t || t[1] !== s.kind || t[2] > s.skill) continue;
      const name = `${id}/${zone.pools?.[id]?.[k] ?? 0}`, uses = t[5] || 1, chance = (zone.up[id] ?? 0) / ids.length;
      let pool = poolNo.get(name);
      if (pool === undefined) { poolNo.set(name, (pool = pools.length)); pools.push({ type: id, up: 0, respawn: t[4] || RESPAWN, value: t[3].reduce((v, [item, , n]) => v + n * uses * valueOf(item), 0) }); }
      pools[pool]!.up += chance;
      if (chance <= 0) continue;
      nodes.push({ pool, chance, secs: s.remountSecs + s.gatherSecs * uses + fightHp / s.dps });
      value += chance * pools[pool]!.value;
    }
    if (nodes.length && !overwhelms && i in legs) sites.push({ i, nodes, value, hp: fightHp }); // a pull that would overwhelm the gatherer: not a spot to stop at
  });
  if (!sites.length) return null;

  // Travel time between every pair of these sites: shortest paths over the legs (a leg may pass other herb spots).
  const time = (g: number, w: number, mob = 0): number => g / s.speed + w / SWIM + mob;
  const adj = new Map<number, [number, number][]>();
  const shapeOf = new Map<string, number>(), hpOf = new Map<string, number>();
  for (const [from, list] of Object.entries(legs)) {
    adj.set(+from, list.map(([to, g, w, , mob]) => [to, time(g, w, mob)]));
    for (const [to, , , shape, , hp] of list) { shapeOf.set(`${from}>${to}`, shape); if (hp) hpOf.set(`${from}>${to}`, hp); }
  }
  const idx = new Map(sites.map((x, k) => [x.i, k]));
  const n = sites.length;
  const timesOf = `${s.speed}|${s.fall}|${sites.map((x) => x.i)}`, ways = input.ways?.get(timesOf) ?? ((all): Ways => ({ secs: all.map((x) => x.secs), prev: all.map((x) => x.prev), seen: new Map() }))(sites.map((x) => fromOne(x.i, adj, idx, n, zone.sites.length))), T = ways.secs;
  input.ways?.set(timesOf, ways);

  // Keep the largest set of sites that can all reach each other (a pocket you can't ride out of can't be on a loop).
  const group = strongGroups(T);
  let keep = [...Array(n).keys()];
  const byGroup = new Map<number, number[]>();
  keep.forEach((k) => byGroup.set(group[k]!, [...(byGroup.get(group[k]!) ?? []), k]));
  keep = [...byGroup.values()].sort((a, b) => worth(b) - worth(a))[0] ?? [];
  function worth(list: number[]): number { return list.reduce((v, k) => v + sites[k]!.value, 0); }
  if (keep.length < 2) return null;

  const sym = (a: number, b: number): number => (T[a]![b]! + T[b]![a]!) / 2;
  const nearCache = new Map<number, number[]>();
  const closest = (a: number): number[] => {
    let l = nearCache.get(a);
    if (!l) { l = keep.filter((x) => x !== a).sort((x, y) => sym(a, x) - sym(a, y)).slice(0, 8); nearCache.set(a, l); }
    return l;
  };

  /** The hops of the quickest way from stop a to stop b over the legs: [from, to] site indices. */
  const hopsOf = (a: number, b: number): [number, number][] => { const out: [number, number][] = [], start = sites[a]!.i; for (let v = sites[b]!.i, p = ways.prev[a]![v]!; v !== start && p >= 0; v = p, p = ways.prev[a]![v]!) out.push([p, v]); return out.reverse(); };
  /** The line between them, x and y pairs in hundredths of a percent of the map. */
  const lineOf = (a: number, b: number): number[] => { const line: number[] = []; for (const [x, y] of hopsOf(a, b)) { const pts = input.shapes?.[shapeOf.get(`${x}>${y}`) ?? -1] ?? []; for (let i = line.length ? 2 : 0; i < pts.length; i++) line.push(pts[i]!); } return line; }; // the joins are shared
  const wide = (zone.box[3] - zone.box[1]) / 10000, high = (zone.box[2] - zone.box[0]) / 10000; // yards a hundredth of a percent
  const at = sites.map((x): [number, number] => [zone.sites[x.i]![0] * 100 * wide, zone.sites[x.i]![1] * 100 * high]);
  /** The sites seen on the way from a to b, with the seconds it takes to turn off for each: at least what the terrain adds to
   *  that way, and what bending off to it takes from where it comes into sight. */
  const seenOn = (a: number, b: number): [number, number][] => {
    const key = a < b ? a * n + b : b * n + a, known = ways.seen.get(key);
    if (known) return known;
    const line = lineOf(a, b), xs = [at[a]![0]], ys = [at[a]![1]], out: [number, number][] = [];
    for (let i = 0; i + 1 < line.length; i += 2) { xs.push(line[i]! * wide); ys.push(line[i + 1]! * high); }
    xs.push(at[b]![0]); ys.push(at[b]![1]);
    const west = Math.min(...xs) - SIGHT, east = Math.max(...xs) + SIGHT, north = Math.min(...ys) - SIGHT, south = Math.max(...ys) + SIGHT;
    for (const k of keep) {
      const [x, y] = at[k]!;
      if (!sites[k]!.value || x < west || x > east || y < north || y > south) continue;
      let near = Infinity;
      for (let i = 1; i < xs.length; i++) {
        const dx = xs[i]! - xs[i - 1]!, dy = ys[i]! - ys[i - 1]!, f = Math.max(0, Math.min(1, ((x - xs[i - 1]!) * dx + (y - ys[i - 1]!) * dy) / (dx * dx + dy * dy || 1)));
        near = Math.min(near, (xs[i - 1]! + f * dx - x) ** 2 + (ys[i - 1]! + f * dy - y) ** 2);
      }
      if (near < SIGHT * SIGHT) out.push([k, k === a || k === b ? 0 : Math.max(0, sym(a, k) + sym(k, b) - sym(a, b), (2 * (SIGHT - Math.sqrt(SIGHT * SIGHT - near))) / s.speed)]);
    }
    ways.seen.set(key, out);
    return out;
  };

  /** Seconds round a line, and the line the way round that's quicker (drops make some legs one way). */
  const ridden = (t: number[]): number => t.reduce((sum, k, i) => sum + T[k]![t[(i + 1) % t.length]!]!, 0);
  const quicker = (t: number[]): number[] => { const back = [...t].reverse(); return ridden(back) < ridden(t) ? back : t; };

  /** An hour of a line: what it earns, a lap's seconds, per pool the share of its spots picked at and the share of those up;
   *  each site's asides ([seconds, from which leg], the shortest first); what a node had to earn a second to be picked, and
   *  what a second of a lap turned out to be worth. */
  interface Hour { value: number; lap: number; floor: number; mark: number; ride: number; on: number[]; share: number[]; asides: Map<number, [number, number][]>; earns: (shorter: 0 | 1, pool: number, on: number) => number }
  const timers = [...new Set(pools.map((p) => p.respawn))], timer = pools.map((p) => timers.indexOf(p.respawn)), GRID = 64;
  const pays = (pool: number, secs: number, floor: number): boolean => pools[pool]!.value > 0 && pools[pool]!.value >= floor * secs;
  function hour(t: number[], floor: number): Hour {
    const ride = ridden(t), asides = new Map<number, [number, number][]>(), on = pools.map(() => 0), secs = pools.map(() => 0);
    t.forEach((a, i) => { for (const [k, aside] of seenOn(a, t[(i + 1) % t.length]!)) { const l = asides.get(k); if (l) l.push([aside, i]); else asides.set(k, [[aside, i]]); } });
    for (const [k, l] of asides) {
      if (l.length > 1) l.sort((x, y) => x[0] - y[0]);
      for (const x of sites[k]!.nodes) if (pays(x.pool, x.secs + l[0]![0], floor)) { on[x.pool]! += x.chance; secs[x.pool]! += x.chance * (x.secs + l[0]![0]); }
    }
    const patches = pools.map((p, i): Patch => ({ up: p.up, on: p.up ? Math.min(1, on[i]! / p.up) : 0, respawn: p.respawn, secs: on[i] ? secs[i]! / on[i]! : 0 }));
    const { lap, nodes } = hourOf(ride, patches, s.hops);
    // To weigh a change without all this again, an hour is looked up: what a pool gives by the share of its spots picked at,
    // for laps as long as now and a fifth shorter.
    const tables = [1, 0.8].map((f) => timers.map((r) => Float64Array.from({ length: GRID + 2 }, (_, q) => found(Math.min(1, q / GRID), r, lap * f, s.hops))));
    const earns = (shorter: 0 | 1, pool: number, some: number): number => { const p = pools[pool]!, q = p.up ? Math.max(0, Math.min(1, some / p.up)) * GRID : 0, i = Math.floor(q), v = tables[shorter]![timer[pool]!]!; return p.up * p.value * (v[i]! + (q - i) * (v[i + 1]! - v[i]!)); };
    const gain = on.reduce((v, x, p) => v + earns(1, p, x) - earns(0, p, x), 0);
    return { value: nodes.reduce((v, x, i) => v + x * pools[i]!.value, 0), lap, floor, mark: Math.max(0, gain) / (0.2 * 3600), ride, on, share: nodes.map((x, i) => (on[i] ? (x * lap) / 3600 / on[i]! : 1)), asides, earns };
  }

  /** An hour of a line at the better of two floors: the one before, and what a second was worth with it. */
  const weigh = (t: number[], was: Hour): Hour => { const a = hour(t, was.floor), b = hour(t, was.mark); return b.value > a.value ? b : a; };

  /** The one change to a line that helps most: a stop (or a run of them, such as a side valley) left out, or one put in or
   *  moved. */
  const stamp = new Int32Array(n), fresh = new Float64Array(n), change = new Float64Array(pools.length), hit = new Int32Array(n), moved = new Int32Array(pools.length), marked = new Uint8Array(pools.length);
  let turn = 0;
  function better(t: number[], was: Hour): number[] | null {
    const m = t.length, now = [0, 1].map((f) => was.on.reduce((v, on, p) => v + was.earns(f as 0 | 1, p, on), 0)), legs = t.map((a, i) => seenOn(a, t[(i + 1) % m]!));
    /** What an hour earns with `count` legs from `first` on replaced by others, about. */
    const guess = (first: number, count: number, others: [number, number][]): number => {
      let saved = 0, v0 = now[0]!, v1 = now[1]!, hits = 0, moves = 0;
      turn++;
      const some = (k: number, aside: number, sign: number): void => {
        for (const x of sites[k]!.nodes) {
          const secs = x.secs + aside;
          if (!pays(x.pool, secs, was.floor)) continue;
          change[x.pool]! += sign * x.chance;
          saved -= sign * x.chance * was.share[x.pool]! * secs;
          if (!marked[x.pool]) { marked[x.pool] = 1; moved[moves++] = x.pool; }
        }
      };
      for (const [a, b] of others) { saved -= T[a]![b]!; for (const [k, aside] of seenOn(a, b)) if (stamp[k] !== turn) { stamp[k] = turn; fresh[k] = aside; hit[hits++] = k; } else if (aside < fresh[k]!) fresh[k] = aside; }
      for (let i = 0; i < count; i++) { const leg = (first + i) % m; saved += T[t[leg]!]![t[(leg + 1) % m]!]!; for (const [k] of legs[leg]!) if (stamp[k] !== turn) { stamp[k] = turn; fresh[k] = Infinity; hit[hits++] = k; } }
      for (let h = 0; h < hits; h++) {
        const k = hit[h]!, l = was.asides.get(k), old = l ? l[0]![0] : Infinity;
        let is = fresh[k]!;
        if (l) for (const [aside, leg] of l) { if (aside >= is) break; if ((leg - first + m) % m >= count) { is = aside; break; } }
        if (is === old) continue;
        if (old < Infinity) some(k, old, -1);
        if (is < Infinity) some(k, is, 1);
      }
      for (let q = 0; q < moves; q++) { const p = moved[q]!, on = was.on[p]!, is = on + change[p]!; v0 += was.earns(0, p, is) - was.earns(0, p, on); v1 += was.earns(1, p, is) - was.earns(1, p, on); change[p] = 0; marked[p] = 0; }
      return v0 + (v1 - v0) * Math.max(-3, Math.min(3, saved / (0.2 * was.lap)));
    };
    let top = now[0]! * (1 + 1e-6), best: (() => number[]) | null = null;
    for (const len of [1, 2, 3, 5, 8, 13, 21, 34]) if (len <= m - 3) for (let i = 0; i < m; i += len > 3 ? len >> 1 : 1) {
      const v = guess((i - 1 + m) % m, len + 1, [[t[(i - 1 + m) % m]!, t[(i + len) % m]!]]);
      if (v > top) { top = v; best = () => t.filter((_, j) => (j - i + m) % m >= len); }
    }
    if (best) return best();
    const on = new Set(t);
    for (let i = 0; i < m; i++) {
      const a = t[i]!, b = t[(i + 1) % m]!;
      for (const k of new Set([...closest(a), ...closest(b)])) {
        if (on.has(k)) continue;
        const v = guess(i, 1, [[a, k], [k, b]]);
        if (v > top) { top = v; best = () => [...t.slice(0, i + 1), k, ...t.slice(i + 1)]; }
      }
      for (const k of closest(b)) {
        if (on.has(k)) continue;
        const v = guess(i, 2, [[a, k], [k, t[(i + 2) % m]!]]);
        if (v > top) { top = v; best = () => t.map((x) => (x === b ? k : x)); }
      }
    }
    return best ? (best as () => number[])() : null;
  }
  interface Line { t: number[]; is: Hour }
  /** A line made better, change by change, for some rounds. */
  function work(start: Line, rounds: number): Line {
    let { t, is } = start;
    for (let round = 1; round <= rounds; round++) {
      const change = better(t, is);
      if (!change) break;
      const next = quicker(change);
      let to: Line = { t: next, is: weigh(next, is) };
      if (round % 6 === 0) { const tidy = quicker(twoOpt(next, sym, closest)), x = weigh(tidy, is); if (x.value > to.is.value) to = { t: tidy, is: x }; }
      if (to.is.value <= is.value) break;
      ({ t, is } = to);
    }
    return { t, is };
  }
  const line = (stops: number[]): Line => { const t = quicker(stops); return { t, is: weigh(t, hour(t, 0)) }; };

  // Lines to start from: the ones given, the whole zone and a few sizes around its richest spots (where the most value lies
  // within a short ride), past the clusters that hold the most until every spot is in sight. The best few are worked on.
  const kept = new Set(keep);
  const given = (input.tries ?? []).map((order) => order.map((i) => idx.get(i)).filter((k): k is number => k !== undefined && kept.has(k))).filter((t) => t.length > 2).map((t) => line(twoOpt(t, sym, closest)));
  const about = new Map(keep.map((k) => [k, keep.filter((j) => Math.hypot(at[k]![0] - at[j]![0], at[k]![1] - at[j]![1]) < 0.8 * SIGHT)]));
  const cover = (set: number[]): number[] => {
    const left = new Set(set), stops: number[] = [], worthOf = new Map(set.map((k) => [k, about.get(k)!.reduce((v, j) => v + (left.has(j) ? sites[j]!.value : 0), 0)]));
    while (left.size) {
      let best = -1, top = -1;
      for (const [k, v] of worthOf) if (v > top) { top = v; best = k; }
      stops.push(best);
      worthOf.delete(best);
      for (const j of about.get(best)!) if (left.delete(j)) for (const k of about.get(j)!) { const v = worthOf.get(k); if (v !== undefined) worthOf.set(k, v - sites[j]!.value); }
      left.delete(best);
    }
    return stops;
  };
  const near = (k: number, secs: number): number[] => keep.filter((j) => sym(k, j) <= secs), starts: number[][] = [keep], picked: number[] = [];
  for (const [k] of keep.map((k) => [k, near(k, 60).reduce((v, j) => v + sites[j]!.value, 0)] as const).sort((a, b) => b[1] - a[1])) {
    if (picked.length >= 6) break;
    if (picked.some((p) => sym(p, k) < 120)) continue; // at least two minutes apart
    picked.push(k);
    for (const secs of [40, 100, 200, 400]) { const set = near(k, secs).sort((a, b) => sym(k, a) - sym(k, b)); if (set.length > 2 && set.length < keep.length) starts.push(set); }
  }
  // And single clusters: the spots around the richest few.
  const middles: number[] = [];
  for (const [k] of keep.map((k) => [k, about.get(k)!.reduce((v, j) => v + sites[j]!.value, 0)] as const).sort((a, b) => b[1] - a[1])) {
    if (middles.length >= 4) break;
    if (middles.some((m) => about.get(m)!.includes(k))) continue;
    middles.push(k);
    starts.push([...about.get(k)!].sort((a, b) => sym(k, a) - sym(k, b)));
  }
  // (An area that's all in sight of a stop or two starts from its spots themselves: a line has three stops at least.)
  let lines = starts.map((set) => { const t = cover(set); return t.length > 2 ? t : set.slice(0, 8); }).filter((t) => t.length > 2).map((t) => work(line(twoOpt(nearestTour(t, sym), sym, closest)), 5));
  if (!lines.length) lines = [line(twoOpt(nearestTour(keep, sym), sym, closest))]; // a handful of spots
  let best = [...given, ...lines.sort((a, b) => b.is.value - a.is.value).slice(0, 3)].map((l) => work(l, 200)).reduce((a, b) => (b.is.value > a.is.value ? b : a));
  const tidy = quicker(improve(best.t, sym)), again = work({ t: tidy, is: weigh(tidy, best.is) }, 50);
  if (again.is.value > best.is.value) best = again;

  const { t: tour, is } = best, rideSecs = is.ride;
  if (!Number.isFinite(rideSecs)) return null;
  // What's picked at, from the leg it's the shortest ride aside from.
  const on = pools.map(() => ({ n: 0, hp: 0, aside: 0 })), spent = tour.map(() => 0), seen: number[] = [];
  for (const [k, [first]] of is.asides) {
    const [aside, leg] = first!, picks = sites[k]!.nodes.filter((x) => pays(x.pool, x.secs + aside, is.floor));
    if (picks.length) seen.push(sites[k]!.i);
    for (const x of picks) { const o = on[x.pool]!; o.n += x.chance; o.hp += x.chance * sites[k]!.hp; o.aside += x.chance * aside; spent[leg]! += x.chance * is.share[x.pool]! * (x.secs + aside); }
  }
  let roadHp = 0;
  const legsOf = tour.map((k, i) => {
    const next = tour[(i + 1) % tour.length]!;
    for (const [x, y] of hopsOf(k, next)) roadHp += hpOf.get(`${x}>${y}`) ?? 0;
    return { site: sites[k]!.i, stop: spent[i]!, line: lineOf(k, next), secs: T[k]![next]! };
  });
  return {
    legs: legsOf, order: tour.map((k) => sites[k]!.i), seen: seen.sort((a, b) => a - b), lapSecs: is.lap, rideSecs, perHour: is.value, roadHp,
    pools: on.flatMap((o, p): Route['pools'] => (o.n > 0 ? [[pools[p]!.type, pools[p]!.up, Math.min(1, o.n / pools[p]!.up), o.hp / o.n, o.aside / o.n]] : [])),
  };
}

/** Shortest travel times from one site to every site in idx (Dijkstra over the legs), and each site's one before on the way. */
function fromOne(start: number, adj: Map<number, [number, number][]>, idx: Map<number, number>, n: number, all: number): { secs: Float64Array; prev: Int32Array } {
  const secs = new Float64Array(n).fill(Infinity), prev = new Int32Array(all).fill(-1);
  const best = new Map<number, number>([[start, 0]]);
  const heap: [number, number][] = [[0, start]];
  while (heap.length) {
    const [t, v] = pop(heap);
    if (t > (best.get(v) ?? Infinity)) continue;
    const k = idx.get(v);
    if (k !== undefined) secs[k] = t;
    for (const [w, dt] of adj.get(v) ?? []) {
      const nt = t + dt;
      if (nt < (best.get(w) ?? Infinity)) { best.set(w, nt); prev[w] = v; push(heap, [nt, w]); }
    }
  }
  return { secs, prev };
}

/** Groups of sites that can all reach each other (strongly connected), from the travel-time table. */
function strongGroups(T: Float64Array[]): number[] {
  const n = T.length, group = new Array<number>(n).fill(-1);
  let g = 0;
  for (let a = 0; a < n; a++) {
    if (group[a] !== -1) continue;
    for (let b = a; b < n; b++) if (group[b] === -1 && Number.isFinite(T[a]![b]!) && Number.isFinite(T[b]![a]!)) group[b] = g;
    g++;
  }
  return group;
}

/** A first loop: always ride to the nearest site not yet visited. */
function nearestTour(keep: number[], d: (a: number, b: number) => number): number[] {
  const left = new Set(keep.slice(1));
  const tour = [keep[0]!];
  while (left.size) {
    const at = tour[tour.length - 1]!;
    let next = -1, nd = Infinity;
    for (const k of left) { const v = d(at, k); if (v < nd) { nd = v; next = k; } }
    tour.push(next);
    left.delete(next);
  }
  return tour;
}

/** Untangle the loop: reverse any stretch whose ends are better joined the other way, until nothing improves.
 *  Up to 250 stops every pair of joins is tried; above that only joins to each stop's nearest others (near), which finds
 *  nearly all the gains at a fraction of the work. */
function twoOpt(tour: number[], d: (a: number, b: number) => number, near?: (a: number) => number[]): number[] {
  const t = [...tour], n = t.length;
  if (n < 5) return t;
  if (n <= 250 || !near) {
    for (let improved = true, passes = 0; improved && passes < 50; passes++) {
      improved = false;
      for (let i = 0; i < n - 2; i++)
        for (let j = i + 2; j < n - (i === 0 ? 1 : 0); j++) {
          const a = t[i]!, b = t[i + 1]!, c = t[j]!, e = t[(j + 1) % n]!;
          if (d(a, c) + d(b, e) < d(a, b) + d(c, e) - 1e-6) {
            for (let l = i + 1, r = j; l < r; l++, r--) [t[l], t[r]] = [t[r]!, t[l]!];
            improved = true;
          }
        }
    }
    return t;
  }
  const pos = new Map<number, number>();
  t.forEach((v, i) => pos.set(v, i));
  const reverse = (i: number, j: number): void => {
    let len = ((j - i + n) % n) + 1;
    for (let l = i, r = j; len > 1; len -= 2) {
      const x = t[l]!, y = t[r]!;
      t[l] = y; t[r] = x; pos.set(y, l); pos.set(x, r);
      l = (l + 1) % n; r = (r - 1 + n) % n;
    }
  };
  for (let improved = true, passes = 0; improved && passes < 50; passes++) {
    improved = false;
    for (let i = 0; i < n; i++) {
      const a = t[i]!, b = t[(i + 1) % n]!;
      for (const c of near(a)) {
        const j = pos.get(c);
        if (j === undefined) continue; // not on this loop
        const e = t[(j + 1) % n]!;
        if (c === b || e === a) continue;
        if (d(a, c) + d(b, e) < d(a, b) + d(c, e) - 1e-6) { reverse((i + 1) % n, j); improved = true; break; }
      }
    }
  }
  return t;
}

/** Move short runs of 1-3 spots to wherever in the loop they fit best (or-opt), until nothing improves. */
function orOpt(tour: number[], d: (a: number, b: number) => number): number[] {
  const t = [...tour], n = t.length;
  for (let improved = true, passes = 0; improved && passes < 50; passes++) {
    improved = false;
    for (let len = 1; len <= 3 && n > len + 2; len++)
      for (let i = 0; i < n; i++) {
        const prev = t[(i - 1 + n) % n]!, first = t[i]!, last = t[(i + len - 1) % n]!, next = t[(i + len) % n]!;
        const gain = d(prev, first) + d(last, next) - d(prev, next);
        let best = 0, bestJ = -1, flip = false;
        for (let j = 0; j < n; j++) {
          // the gap between t[j] and t[j+1], outside the run
          const off = (j - i + n) % n;
          if (off < len || off === n - 1) continue;
          const a = t[j]!, b = t[(j + 1) % n]!;
          const add = d(a, first) + d(last, b) - d(a, b), addFlip = d(a, last) + d(first, b) - d(a, b);
          if (gain - add > best + 1e-6) { best = gain - add; bestJ = j; flip = false; }
          if (gain - addFlip > best + 1e-6) { best = gain - addFlip; bestJ = j; flip = true; }
        }
        if (bestJ < 0) continue;
        const run: number[] = [];
        for (let k = 0; k < len; k++) run.push(t[(i + k) % n]!);
        if (flip) run.reverse();
        const after = t[bestJ]!;
        const rest = t.filter((_, k) => (k - i + n) % n >= len);
        rest.splice(rest.indexOf(after) + 1, 0, ...run);
        t.splice(0, n, ...rest);
        improved = true;
      }
  }
  return t;
}

/** 2-opt and or-opt in turn until neither finds anything. */
function improve(tour: number[], d: (a: number, b: number) => number): number[] {
  let t = tour, len = loopLength(t, d);
  for (let i = 0; i < 20; i++) {
    t = orOpt(twoOpt(t, d), d);
    const l = loopLength(t, d);
    if (l >= len - 1e-6) break;
    len = l;
  }
  return t;
}

const loopLength = (t: number[], d: (a: number, b: number) => number): number => t.reduce((s, k, i) => s + d(k, t[(i + 1) % t.length]!), 0);

function push(h: [number, number][], v: [number, number]): void {
  h.push(v);
  for (let i = h.length - 1; i > 0;) {
    const p = (i - 1) >> 1;
    if (h[p]![0] <= h[i]![0]) break;
    [h[p], h[i]] = [h[i]!, h[p]!];
    i = p;
  }
}
function pop(h: [number, number][]): [number, number] {
  const top = h[0]!, last = h.pop()!;
  if (h.length) {
    h[0] = last;
    for (let i = 0; ;) {
      const l = i * 2 + 1, r = l + 1;
      let m = i;
      if (l < h.length && h[l]![0] < h[m]![0]) m = l;
      if (r < h.length && h[r]![0] < h[m]![0]) m = r;
      if (m === i) break;
      [h[m], h[i]] = [h[i]!, h[m]!];
      i = m;
    }
  }
  return top;
}
