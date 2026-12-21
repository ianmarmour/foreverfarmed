// Travel across a zone's terrain grid (lib/terrain.ts), the way a player rides it without tricks:
//   - ride over ground no steeper than MAX_SLOPE; steep-but-rideable ground and narrow ledges cost extra, so routes
//     keep to comfortable ground;
//   - swim through water deep enough to swim (slower), and climb out only where the shore is rideable;
//   - drop down a cliff only when the fall costs at most the allowed share of health (fall damage in 1.12 is a share of
//     maximum health: none under 14.57 yards, then 1.8% a yard); landing in deep water costs nothing. A drop is one way:
//     nothing climbs back up it;
//   - never through holes (caves, buildings: separate models we don't read) or outside the terrain.
import { UNIT, steepness, type ZoneGrid } from './terrain.ts';

export const MAX_SLOPE = Math.tan((45 * Math.PI) / 180);
const EASY_SLOPE = Math.tan((30 * Math.PI) / 180);
const SWIM_DEPTH = 1.6; // yards of water over the ground before a character swims
/** Reference speeds (yards a second) the path is chosen with: a 60% mount, base swimming. */
const RIDE = 11.2, SWIM = 4.72;

/** The highest fall (yards) costing at most `share` (0..1) of maximum health. */
export const safeFall = (share: number): number => 14.57 + (share * 100) / 1.8;

export interface Leg {
  /** yards ridden and swum */
  ground: number;
  swim: number;
  /** the largest drop taken, yards (0: none) */
  drop: number;
}

/** What each square is for travel: 0 out of bounds, 1 ground, 2 steep-but-rideable ground, 3 swim, 4 too steep. */
export function classify(g: ZoneGrid): Uint8Array {
  const out = new Uint8Array(g.rows * g.cols);
  for (let r = 0; r < g.rows; r++)
    for (let k = 0; k < g.cols; k++) {
      const i = r * g.cols + k;
      if (!g.known[i] || g.hole[i]) continue;
      const w = g.water[i]!;
      if (!Number.isNaN(w) && w - g.centre[i]! > SWIM_DEPTH) { out[i] = 3; continue; }
      const s = steepness(g, r, k);
      out[i] = s > MAX_SLOPE ? 4 : s > EASY_SLOPE ? 2 : 1;
    }
  return out;
}

/** The level a traveller stands at on a square: the water surface when swimming, else the ground. */
const level = (g: ZoneGrid, kind: Uint8Array, i: number): number => (kind[i] === 3 ? g.water[i]! : g.centre[i]!);

const N8: [number, number, number][] = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [1, 1, Math.SQRT2]];

/**
 * A traveller over one zone: travel(from, targets, radius, maxFall) gives the leg to every target square within
 * `radius` yards of riding, and prev, each square's previous square on the way (to draw a path). Its buffers are
 * reused from one search to the next (only the squares a search touched are reset).
 */
export function traveller(g: ZoneGrid, kind: Uint8Array): (from: number, targets: Set<number>, radius: number, maxFall: number) => { legs: Map<number, Leg>; prev: Int32Array } {
  const n = g.rows * g.cols;
  const time = new Float64Array(n).fill(Infinity);
  const ground = new Float32Array(n), swim = new Float32Array(n), drop = new Float32Array(n);
  // How far the traveller has been falling on reaching a square: steep steps down in a row are one fall.
  const falling = new Float32Array(n);
  const prev = new Int32Array(n).fill(-1);
  const narrow = new Uint8Array(n);
  for (let r = 0; r < g.rows; r++) for (let k = 0; k < g.cols; k++) if (kind[r * g.cols + k] !== 3 && tight(kind, g, r, k)) narrow[r * g.cols + k] = 1;
  const touched: number[] = [];
  return (from, targets, radius, maxFall) => {
    for (const i of touched) { time[i] = Infinity; prev[i] = -1; }
    touched.length = 0;
    const heap = new Heap();
    time[from] = 0;
    ground[from] = swim[from] = drop[from] = falling[from] = 0;
    touched.push(from);
    heap.push(from, 0);
    const found = new Map<number, Leg>();
    const limit = radius / RIDE;
    while (heap.size) {
      const [i, t] = heap.pop();
      if (t > time[i]!) continue;
      if (t > limit) break;
      if (targets.has(i) && i !== from) found.set(i, { ground: ground[i]!, swim: swim[i]!, drop: drop[i]! });
      const r = (i / g.cols) | 0, k = i - r * g.cols;
      const here = level(g, kind, i);
      for (const [dr, dk, d] of N8) {
        const rr = r + dr, kk = k + dk;
        if (rr < 0 || kk < 0 || rr >= g.rows || kk >= g.cols) continue;
        const j = rr * g.cols + kk;
        const kj = kind[j]!;
        if (!kj) continue;
        const run = d * UNIT;
        const dz = level(g, kind, j) - here;
        const over = -dz / run > MAX_SLOPE; // a step down steeper than anyone can ride: falling
        // A cliff face (too steep to stand on) is only ever fallen down: never ridden onto, along or up out of.
        if ((kj === 4 || kind[i] === 4) && !over && !(kind[i] === 4 && kj !== 4 && dz <= 0)) continue; // (landing off it is fine)
        let fall = 0;
        if (dz > 0) {
          if (dz / run > MAX_SLOPE) continue; // too steep to ride up (or to climb out of the water)
        } else if (over) {
          // Over the edge: this fall carries on from any fall before it. Deep water ends it safely; ground only within
          // the allowed fall.
          fall = falling[i]! - dz;
          if (kj !== 3 && fall > maxFall) continue;
        }
        const swimming = kind[i] === 3 && kj === 3;
        // Comfort: steep-but-rideable ground and a ledge (too few rideable neighbours) cost more.
        const dt = (run / (swimming ? SWIM : RIDE)) * (kj === 2 ? 1.3 : 1) * (narrow[j] ? 1.5 : 1);
        const nt = t + dt;
        if (nt < time[j]!) {
          if (time[j] === Infinity) touched.push(j);
          time[j] = nt;
          ground[j] = ground[i]! + (swimming ? 0 : run);
          swim[j] = swim[i]! + (swimming ? run : 0);
          drop[j] = Math.max(drop[i]!, fall);
          falling[j] = kj === 3 ? 0 : fall; // riding on (fall 0) or landing in water ends a fall
          prev[j] = i;
          heap.push(j, nt);
        }
      }
    }
    return { legs: found, prev };
  };
}

/** A ledge: fewer than 6 of the square's 8 neighbours can be ridden or swum. */
function tight(kind: Uint8Array, g: ZoneGrid, r: number, k: number): boolean {
  let ok = 0;
  for (const [dr, dk] of N8) {
    const rr = r + dr, kk = k + dk;
    if (rr < 0 || kk < 0 || rr >= g.rows || kk >= g.cols) continue;
    const v = kind[rr * g.cols + kk]!;
    if (v && v !== 4) ok++;
  }
  return ok < 6;
}

/** The square to stand on to gather a node at (r, k): the easiest ground within one square (gathering range). */
export function standAt(g: ZoneGrid, kind: Uint8Array, r: number, k: number): number | null {
  let best: number | null = null, bestScore = Infinity;
  for (let dr = -1; dr <= 1; dr++)
    for (let dk = -1; dk <= 1; dk++) {
      const rr = r + dr, kk = k + dk;
      if (rr < 0 || kk < 0 || rr >= g.rows || kk >= g.cols) continue;
      const i = rr * g.cols + kk, v = kind[i]!;
      if (!v || v === 4) continue;
      const score = (v === 1 ? 0 : v === 2 ? 1 : 2) + Math.hypot(dr, dk) * 0.1;
      if (score < bestScore) { bestScore = score; best = i; }
    }
  return best;
}

/** A binary min-heap of (square, time). */
class Heap {
  private ids: number[] = [];
  private keys: number[] = [];
  get size(): number { return this.ids.length; }
  push(id: number, key: number): void {
    const a = this.ids, b = this.keys;
    let i = a.length;
    a.push(id); b.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (b[p]! <= key) break;
      a[i] = a[p]!; b[i] = b[p]!; i = p;
    }
    a[i] = id; b[i] = key;
  }
  pop(): [number, number] {
    const a = this.ids, b = this.keys;
    const top: [number, number] = [a[0]!, b[0]!];
    const id = a.pop()!, key = b.pop()!;
    if (a.length) {
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i, mk = key;
        if (l < a.length && b[l]! < mk) { m = l; mk = b[l]!; }
        if (r < a.length && b[r]! < mk) { m = r; mk = b[r]!; }
        if (m === i) break;
        a[i] = a[m]!; b[i] = b[m]!; i = m;
      }
      a[i] = id; b[i] = key;
    }
    return top;
  }
}
