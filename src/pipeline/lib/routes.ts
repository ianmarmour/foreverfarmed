// Herbing and mining routes: the best closed loop through a zone's herb or ore nodes, for a character's skill, travel
// speed and fall setting, valued at reference prices. Pure computation: npm run routes works out every zone's loops with it
// ahead of time (src/pipeline/routes.ts).
//
// A loop is ridden over and over. Each lap: ride every leg (terrain paths from public/data/paths, ground and swim
// yards), and stop at each site that has a node up (gathering, then remounting; an ore vein takes several swings, each
// with its own loot). A site has a herb up with the share
// of that herb's spots its pools keep up (public/data/nodes.json); a lap shorter than the respawn finds the spots it
// picked last time not back yet. Mobs cost time: riding past them (the seconds the paths file gives each leg: fights
// worked out at its reference damage a second), and fighting the ones in reach of a site when stopping there (their
// health at the character's damage a second, elites the same; a site where that pull would overwhelm the gatherer is skipped).
//
// Layering: every layer has its own copy of the nodes. A lap ridden right after a layer swap finds every spot as if
// unpicked (at its full share up), not only the ones respawned since the last lap; a swap is free (you ride on while
// it goes through), and up to one a lap counts.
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
}

export interface Route {
  /** the loop, as site indices (into the zone's sites), in riding order; it closes back to the first */
  order: number[];
  lapSecs: number;
  rideSecs: number;
  /** expected herbs gathered a lap (layer swaps included) and gold (copper) an hour */
  nodesPerLap: number;
  /** herbs a lap without layer swaps, and on a lap with every spot up (just after a swap) */
  plainPerLap: number;
  freshPerLap: number;
  perHour: number;
  /** health of the mobs fought a lap, on average, at stops and on the way (part of lapSecs: at the settings' dps at stops,
   *  at the paths file's reference dps on the way, which the settings' dps should match) */
  hpPerLap: number;
  /** per herb item, without layer swaps (as plainPerLap): [item, units an hour, copper an hour, units an hour if
   *  every lap found every spot up (as freshPerLap)] */
  items: [number, number, number, number][];
  /** the loop to draw and animate, stop by stop in riding order: the site, the seconds spent there on average
   *  (gathering and remounting when a herb is up), then the line ridden to the next stop (x, y pairs in hundredths of a
   *  percent of the zone map) and the seconds that ride takes */
  legs: { site: number; stop: number; line: number[]; secs: number }[];
}

const SWIM = 4.72; // yards a second
const RESPAWN = 300; // seconds, the usual herb timer

/** A site: its chance of a node up, what a visit earns and yields, and the seconds a visit stops for (on average). */
interface Site { i: number; chance: number; value: number; stop: number; respawn: number; items: [number, number][]; hp: number }

/** The best loop for these settings, or null when no herb in the zone is gatherable. */
export function bestRoute(input: RouteInput, s: RouteSettings): Route | null {
  const { zone, types, paths, valueOf } = input;
  const legs = paths.legs[s.fall] ?? paths.legs[0] ?? {};

  // What each site is worth a visit: each herb that can grow there, at its share up, split among the nodes it can be.
  const sites: Site[] = [];
  zone.sites.forEach(([, , ids], i) => {
    let chance = 0, value = 0, stop = 0, respawn = 0;
    const items = new Map<number, number>();
    for (const id of ids) {
      const t = types[id];
      if (!t || t[1] !== s.kind || t[2] > s.skill) continue;
      const p = (zone.up[id] ?? 0) / ids.length, uses = t[5] || 1;
      chance += p;
      stop += p * (s.remountSecs + s.gatherSecs * uses);
      respawn = Math.max(respawn, t[4] || RESPAWN);
      for (const [item, pct, n] of t[3]) {
        const units = p * (pct / 100) * n * uses;
        items.set(item, (items.get(item) ?? 0) + units);
        value += units * valueOf(item);
      }
    }
    // Stopping (only when a node is up) brings the mobs in reach.
    const [fightHp, overwhelms] = paths.fight?.[i] ?? [0, 0];
    if (overwhelms) return; // a pull there would overwhelm the gatherer: not a spot to stop at
    stop += chance * (fightHp / s.dps);
    if (chance > 0 && i in legs) sites.push({ i, chance, value, stop, respawn, items: [...items], hp: chance * fightHp });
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
  const T = sites.map((x) => fromOne(x.i, adj, idx, n));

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
    const rate = lapValue(t) / lapTime(t);
    if (rate > bestRate) { bestRate = rate; tour = t; }
  }
  // The loops given to try, in their own riding order (less any site this setting can't use).
  const kept = new Set(keep);
  for (const order of input.tries ?? []) {
    const own = order.map((i) => idx.get(i)).filter((k): k is number => k !== undefined && kept.has(k));
    if (own.length < 3) continue;
    const t = trim(twoOpt(own, sym, closest));
    const rate = lapValue(t) / lapTime(t);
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
  const lapSecs = lapTime(tour);
  const items = new Map<number, number>(), freshItems = new Map<number, number>();
  let nodes = 0, plain = 0, fresh = 0, hp = 0;
  for (const k of tour) {
    const x = sites[k]!, f = Math.min(1, lapSecs / x.respawn), g = upShare(f, lapSecs);
    nodes += x.chance * g;
    plain += x.chance * f;
    fresh += x.chance;
    hp += x.hp;
    for (const [item, u] of x.items) { items.set(item, (items.get(item) ?? 0) + u * f); freshItems.set(item, (freshItems.get(item) ?? 0) + u); }
  }
  const laps = 3600 / lapSecs;
  // The line of each ride: the legs from one stop to the next (a ride may pass other herb spots on the way).
  const drawn = tour.map((k, at) => {
    const a = sites[k]!.i, b = sites[tour[(at + 1) % tour.length]!]!.i;
    const line: number[] = [];
    const hops = chain(a, b, adj);
    hops.forEach(([x, y]) => {
      hp += hpOf.get(`${x}>${y}`) ?? 0; // the mobs fought on the way
      const pts = input.shapes?.[shapeOf.get(`${x}>${y}`) ?? -1] ?? [];
      line.push(...(line.length ? pts.slice(2) : pts)); // the joins are shared
    });
    return { site: a, stop: sites[k]!.stop, line, secs: T[k]![tour[(at + 1) % tour.length]!]! };
  });
  return {
    legs: drawn,
    order: tour.map((k) => sites[k]!.i),
    lapSecs, rideSecs, nodesPerLap: nodes, plainPerLap: plain, freshPerLap: fresh, hpPerLap: hp,
    perHour: lapValue(tour) * laps,
    items: [...items].map(([item, u]): [number, number, number, number] => [item, u * laps, u * laps * valueOf(item), (freshItems.get(item) ?? 0) * laps]).sort((a, b) => b[2] - a[2]),
  };

  // Drop what doesn't pay: a run of consecutive spots (one spot, or a whole side valley ridden in and back out) whose
  // removal makes the loop earn more an hour: its value against the ride and stops it saves, counting that a shorter
  // lap finds fewer spots back (and, with layer swaps, more of its laps on a fresh layer). Repeat until no run's removal
  // helps, re-tidying the loop as it shrinks. Spots are summed by respawn, so a removal is weighed without a pass over
  // the loop.
  function trim(start: number[]): number[] {
    const timers = [...new Set(sites.map((x) => x.respawn))], C = timers.length;
    const cls = sites.map((x) => timers.indexOf(x.respawn));
    const earn = (sum: Float64Array, run: Float64Array, lap: number): number => {
      if (lap <= 0) return -Infinity;
      let v = 0;
      for (let c = 0; c < C; c++) v += (sum[c]! - run[c]!) * upShare(Math.min(1, lap / timers[c]!), lap);
      return v / lap;
    };
    const sum = new Float64Array(C), run = new Float64Array(C), none = new Float64Array(C);
    let tour = start;
    for (let round = 0; round < 200 && tour.length > 3; round++) {
      const n = tour.length, lap = lapTime(tour);
      sum.fill(0);
      for (const k of tour) sum[cls[k]!]! += sites[k]!.value;
      let best: [number, number] | null = null, bestRate = earn(sum, none, lap) * (1 + 1e-9);
      for (let at = 0; at < n; at++) {
        const before = tour[(at - 1 + n) % n]!;
        let inside = 0, stops = 0;
        run.fill(0);
        for (let len = 1; len <= Math.min(40, n - 3); len++) {
          const k = tour[(at + len - 1) % n]!;
          run[cls[k]!]! += sites[k]!.value;
          stops += sites[k]!.stop;
          if (len > 1) inside += sym(tour[(at + len - 2) % n]!, k);
          const after = tour[(at + len) % n]!;
          const saved = sym(before, tour[at]!) + inside + sym(k, after) - sym(before, after) + stops;
          const rate = earn(sum, run, lap - saved);
          if (rate > bestRate) { bestRate = rate; best = [at, len]; }
        }
      }
      if (!best) break;
      const [at, len] = best;
      tour = tour.filter((_, i) => (i - at + n) % n >= len);
      if (round % 10 === 9) tour = twoOpt(tour, sym, closest);
    }
    return twoOpt(tour, sym, closest);
  }

  function lapTime(t: number[]): number {
    return t.reduce((sum, k, at) => sum + sym(k, t[(at + 1) % t.length]!) + sites[k]!.stop, 0);
  }
  // A site picked a lap ago is back only if the lap took longer than its respawn, or a layer swap came between.
  function lapValue(t: number[]): number {
    const lap = lapTime(t);
    return t.reduce((v, k) => v + sites[k]!.value * upShare(Math.min(1, lap / sites[k]!.respawn), lap), 0);
  }
  /** The share of a spot's chance a lap finds, on average: back since last lap (f), or all of it on a lap after a swap. */
  function upShare(f: number, lap: number): number {
    const swapped = Math.min(1, (s.hops * lap) / 3600);
    return f + swapped * (1 - f);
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
