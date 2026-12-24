// Herbing and mining routes: the best closed loop through a zone's herb or ore nodes, for a character's skill, travel
// speed and fall setting, valued at reference prices. Pure computation: npm run routes works out every zone's loops with it
// ahead of time (src/pipeline/routes.ts).
//
// A loop is ridden over and over. Each lap: ride every leg (terrain paths from public/data/paths, ground and swim
// yards), and stop at each site that has a node up (gathering, then remounting; an ore vein takes several swings, each
// with its own loot). How many an hour finds is src/web/picks.ts: a node's pools keep a share of its spots up
// (public/data/nodes.json), and a picked one comes back after its respawn anywhere in its pool, on the loop or off it.
// Mobs cost time: riding past them (the seconds the paths file gives each leg: fights
// worked out at its reference damage a second), and fighting the ones in reach of a site when stopping there (their
// health at the character's damage a second, elites the same; a site where that pull would overwhelm the gatherer is skipped).
//
// Layering: every layer has its own copy of the nodes, so after a layer swap every pool is full again; a swap is free (you
// ride on while it goes through).
import { found, hourOf, type Patch } from '../../web/picks.ts';
import type { NodesFile, PathsFile } from '../../shared/types.d.ts';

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
  /** seconds to spend polishing the winning loop (0 for a quick answer, as when ranking every zone) */
  polishMs?: number;
  /** what one unit of an item earns, in copper (0: nothing) */
  valueOf: (item: number) => number;
  /** loops to start from as well (site indices, as Route.order): ones found for nearby settings, so a setting that can
   *  ride them never ends up with a worse loop */
  tries?: number[][];
  /** kept between calls for a zone: the travel times between its sites, by travel settings and sites */
  times?: Map<string, Float64Array[]>;
}

export interface Route {
  /** the loop, as site indices (into the zone's sites), in riding order; it closes back to the first */
  order: number[];
  lapSecs: number;
  rideSecs: number;
  /** what an hour earns (copper) */
  perHour: number;
  /** health of the mobs fought on the way a lap (in rideSecs at the paths file's reference damage a second, which the
   *  settings' dps should match) */
  roadHp: number;
  /** per pool of a node: [node, how many it keeps up, the share of its spots on the loop, health of the mobs fought at one
   *  of its nodes] */
  pools: [number, number, number, number][];
  /** the loop to draw and animate, stop by stop in riding order: the site, the seconds spent there on average
   *  (gathering and remounting when a herb is up), then the line ridden to the next stop (x, y pairs in hundredths of a
   *  percent of the zone map) and the seconds that ride takes */
  legs: { site: number; stop: number; line: number[]; secs: number }[];
}

const SWIM = 4.72; // yards a second
const RESPAWN = 300; // seconds, the usual herb timer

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
      if (pool === undefined) { poolNo.set(name, (pool = pools.length)); pools.push({ type: id, up: 0, respawn: t[4] || RESPAWN, value: t[3].reduce((v, [item, pct, n]) => v + (pct / 100) * n * uses * valueOf(item), 0) }); }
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
  const timesOf = `${s.speed}|${s.fall}|${sites.map((x) => x.i)}`, T = input.times?.get(timesOf) ?? sites.map((x) => fromOne(x.i, adj, idx, n));
  input.times?.set(timesOf, T);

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
    if (!l) { l = keep.filter((x) => x !== a).sort((x, y) => sym(a, x) - sym(a, y)).slice(0, 16); nearCache.set(a, l); }
    return l;
  };

  // Loops to try: the whole zone, and loops of a few sizes around its richest spots (where the most herb value lies
  // within a short ride). Each is trimmed of detours that don't pay; the one earning the most an hour wins.
  const starts: number[][] = [keep];
  const near = (k: number, secs: number): number[] => keep.filter((j) => sym(k, j) <= secs);
  const seeds = keep.map((k) => [k, near(k, 60).reduce((v, j) => v + sites[j]!.value, 0)] as const).sort((a, b) => b[1] - a[1]);
  const picked: number[] = [];
  for (const [k] of seeds) {
    if (picked.length >= 8) break;
    if (picked.some((p) => sym(p, k) < 120)) continue; // seeds at least two minutes apart
    picked.push(k);
    for (const secs of [150, 300, 600]) { const set = near(k, secs); if (set.length >= 4 && set.length < keep.length) starts.push(set); }
  }
  let tour: number[] = [], bestRate = -1;
  for (const set of starts) {
    const t = trim(twoOpt(nearestTour(set, sym), sym, closest));
    const rate = hour(t).value;
    if (rate > bestRate) { bestRate = rate; tour = t; }
  }
  // The loops given to try, in their own riding order (less any site this setting can't use).
  const kept = new Set(keep);
  for (const order of input.tries ?? []) {
    const own = order.map((i) => idx.get(i)).filter((k): k is number => k !== undefined && kept.has(k));
    if (own.length < 3) continue;
    const t = trim(twoOpt(own, sym, closest));
    const rate = hour(t).value;
    if (rate > bestRate) { bestRate = rate; tour = t; }
  }
  // Polish the winner: local moves until none helps, then shake it up and retry a while, keeping any shorter loop.
  tour = input.polishMs ? polish(improve(tour, sym), sym, input.polishMs) : improve(tour, sym);

  // Ride it whichever way round is quicker (drops make some legs one way).
  const ride = (t: number[]): number => t.reduce((sum, k, at) => sum + T[k]![t[(at + 1) % t.length]!]!, 0);
  const back = [...tour].reverse();
  if (ride(back) < ride(tour)) tour = back;
  if (!Number.isFinite(ride(tour))) return null;

  const rideSecs = ride(tour);
  const best = hour(tour, rideSecs);
  let roadHp = 0;
  // The line of each ride: the legs from one stop to the next (a ride may pass other herb spots on the way).
  const drawn = tour.map((k, at) => {
    const a = sites[k]!.i, b = sites[tour[(at + 1) % tour.length]!]!.i;
    const line: number[] = [];
    const hops = chain(a, b, adj);
    hops.forEach(([x, y]) => {
      roadHp += hpOf.get(`${x}>${y}`) ?? 0;
      const pts = input.shapes?.[shapeOf.get(`${x}>${y}`) ?? -1] ?? [];
      line.push(...(line.length ? pts.slice(2) : pts)); // the joins are shared
    });
    return { site: a, stop: stopSecs(sites[k]!, best.share), line, secs: T[k]![tour[(at + 1) % tour.length]!]! };
  });
  return {
    legs: drawn,
    order: tour.map((k) => sites[k]!.i),
    lapSecs: best.lap, rideSecs, perHour: best.value, roadHp,
    pools: best.on.flatMap((on, p): [number, number, number, number][] => (on > 0 ? [[pools[p]!.type, pools[p]!.up, Math.min(1, on), tour.reduce((h, k) => h + sites[k]!.hp * chanceOf(sites[k]!, p), 0) / (on * pools[p]!.up)]] : [])),
  };

  function chanceOf(x: Site, pool: number): number { return x.nodes.find((n) => n.pool === pool)?.chance ?? 0; }
  /** Seconds a visit stops for, with a share of each pool's nodes on the loop up. */
  function stopSecs(x: Site, share: number[]): number { return x.nodes.reduce((t, n) => t + n.chance * n.secs * share[n.pool]!, 0); }
  /** An hour of a loop: what it earns, a lap's seconds, and per pool the share of its spots on it and the share of those up. */
  function hour(t: number[], rideSecs = t.reduce((sum, k, at) => sum + sym(k, t[(at + 1) % t.length]!), 0)): { value: number; lap: number; on: number[]; share: number[] } {
    const on = pools.map(() => 0), secs = pools.map(() => 0);
    for (const k of t) for (const n of sites[k]!.nodes) { on[n.pool]! += n.chance; secs[n.pool]! += n.chance * n.secs; }
    const patches = pools.map((p, i): Patch => ({ up: p.up, on: p.up ? Math.min(1, on[i]! / p.up) : 0, respawn: p.respawn, secs: on[i] ? secs[i]! / on[i]! : 0 }));
    const { lap, nodes } = hourOf(rideSecs, patches, s.hops);
    return { value: nodes.reduce((v, n, i) => v + n * pools[i]!.value, 0), lap, on: patches.map((p) => p.on), share: nodes.map((n, i) => (on[i] ? (n * lap) / 3600 / on[i]! : 0)) };
  }

  // Drop what doesn't pay: a run of consecutive spots (one spot, or a whole side valley ridden in and back out) whose
  // removal makes the loop earn more an hour: its nodes against the ride and stops it saves. Repeat until no run's removal
  // helps, re-tidying the loop as it shrinks. To weigh a removal without a pass over the loop, an hour is looked up: what a
  // pool gives by the share of its spots on the loop, for laps as long as now and a fifth shorter.
  function trim(start: number[]): number[] {
    const timers = [...new Set(pools.map((p) => p.respawn))], cls = pools.map((p) => timers.indexOf(p.respawn)), GRID = 64;
    let tour = start, was = hour(tour);
    for (let round = 0; round < 200 && tour.length > 3; round++) {
      const n = tour.length, tables = [1, 0.8].map((f) => timers.map((r) => Float64Array.from({ length: GRID + 2 }, (_, q) => found(Math.min(1, q / GRID), r, was.lap * f, s.hops))));
      const earns = (at: 0 | 1, pool: number, on: number): number => { const q = Math.max(0, on) * GRID, i = Math.floor(q), t = tables[at]![cls[pool]!]!; return pools[pool]!.up * pools[pool]!.value * (t[i]! + (q - i) * (t[i + 1]! - t[i]!)); };
      const now = [0, 1].map((at) => was.on.reduce((v, on, p) => v + earns(at as 0 | 1, p, on), 0)), stop = tour.map((k) => stopSecs(sites[k]!, was.share)), left = [...was.on];
      let best: [number, number] | null = null, bestRate = now[0]! * (1 + 1e-9);
      for (let at = 0; at < n; at++) {
        const before = tour[(at - 1 + n) % n]!, touched = new Set<number>();
        let inside = 0, stops = 0, v0 = now[0]!, v1 = now[1]!;
        for (let len = 1; len <= Math.min(40, n - 3); len++) {
          const k = tour[(at + len - 1) % n]!;
          for (const { pool, chance } of sites[k]!.nodes) {
            const on = left[pool]!, less = on - chance / pools[pool]!.up;
            v0 += earns(0, pool, less) - earns(0, pool, on); v1 += earns(1, pool, less) - earns(1, pool, on);
            left[pool] = less; touched.add(pool);
          }
          stops += stop[(at + len - 1) % n]!;
          if (len > 1) inside += sym(tour[(at + len - 2) % n]!, k);
          const after = tour[(at + len) % n]!;
          const saved = sym(before, tour[at]!) + inside + sym(k, after) - sym(before, after) + stops, rate = v0 + (v1 - v0) * Math.min(3, saved / (0.2 * was.lap));
          if (rate > bestRate) { bestRate = rate; best = [at, len]; }
        }
        for (const p of touched) left[p] = was.on[p]!;
      }
      if (!best) break;
      const [at, len] = best;
      let next = tour.filter((_, i) => (i - at + n) % n >= len);
      if (round % 10 === 9) next = twoOpt(next, sym, closest);
      const is = hour(next);
      if (is.value <= was.value) break;
      tour = next; was = is;
    }
    return twoOpt(tour, sym, closest);
  }
}

/** Shortest travel times from one site to every site in idx (Dijkstra over the legs). */
function fromOne(start: number, adj: Map<number, [number, number][]>, idx: Map<number, number>, n: number): Float64Array {
  const out = new Float64Array(n).fill(Infinity);
  const best = new Map<number, number>([[start, 0]]);
  const heap: [number, number][] = [[0, start]];
  while (heap.length) {
    const [t, v] = pop(heap);
    if (t > (best.get(v) ?? Infinity)) continue;
    const k = idx.get(v);
    if (k !== undefined) out[k] = t;
    for (const [w, dt] of adj.get(v) ?? []) {
      const nt = t + dt;
      if (nt < (best.get(w) ?? Infinity)) { best.set(w, nt); push(heap, [nt, w]); }
    }
  }
  return out;
}

/** The hops of the quickest way from site a to site b over the legs: [from, to] pairs. */
function chain(a: number, b: number, adj: Map<number, [number, number][]>): [number, number][] {
  const best = new Map<number, number>([[a, 0]]), prev = new Map<number, number>();
  const heap: [number, number][] = [[0, a]];
  while (heap.length) {
    const [t, v] = pop(heap);
    if (v === b) break;
    if (t > (best.get(v) ?? Infinity)) continue;
    for (const [w, dt] of adj.get(v) ?? []) {
      const nt = t + dt;
      if (nt < (best.get(w) ?? Infinity)) { best.set(w, nt); prev.set(w, v); push(heap, [nt, w]); }
    }
  }
  const hops: [number, number][] = [];
  for (let v = b; v !== a && prev.has(v); v = prev.get(v)!) hops.unshift([prev.get(v)!, v]);
  return hops;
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

/** Shake and retry: cut the loop in four places and rejoin it the other way (double bridge), tidy it, and keep it if
 *  it's shorter; repeat for a time budget. Seeded, so the same data gives the same loop. */
function polish(tour: number[], d: (a: number, b: number) => number, ms: number): number[] {
  const n = tour.length;
  if (n < 8) return tour;
  let best = tour, bestLen = loopLength(tour, d), seed = n * 7919 + 1;
  const rand = (m: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % m; };
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const cuts = [rand(n), rand(n), rand(n)].sort((a, b) => a - b);
    const [p, q, r] = cuts as [number, number, number];
    if (p + 1 >= q || q + 1 >= r) continue;
    const t = [...best.slice(0, p + 1), ...best.slice(q + 1, r + 1), ...best.slice(p + 1, q + 1), ...best.slice(r + 1)];
    const tidy = improve(t, d), len = loopLength(tidy, d);
    if (len < bestLen - 1e-6) { best = tidy; bestLen = len; }
  }
  return best;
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
