// Walking inside a dungeon, from the game client's own geometry: every solid triangle of the dungeon (its one big model,
// or its terrain tiles and the buildings on them) is put into columns of CELL yards, and wherever a surface that isn't too
// steep has room for a character above it, there is a floor to stand on. Floors next to each other within a step connect
// (stairs, ramps); a floor further down is a drop, one way. Walls, being solid, separate what they stand between.
export const CELL = 0.5; // yards
const TALL = 1.9; // yards of room a character needs
const STEP = 1.0; // yards up or down between neighbouring columns: stairs and ramps (up to about 60 degrees)
// Falls. A group steps off a ledge, but doesn't leap down to another storey, though 14 yards cost no health: with those let,
// Lower Blackrock Spire's way went from the Scarshield hall straight down to War Master Voone.
const DROP = 6; // yards
const JUMP = 22; // yards: the most to jump down to a boss no walk leads to, before a longer fall is tried
const STEEPEST = Math.cos((52 * Math.PI) / 180);

export interface Inside {
  /** north-west corner in world yards (row 0 is the largest x, column 0 the largest y), and the size in columns */
  x0: number;
  y0: number;
  rows: number;
  cols: number;
  /** floors: the column each is in, its height; the floors of column c are start[c] up to start[c + 1], lowest first */
  cell: Int32Array;
  z: Float32Array;
  start: Int32Array;
  /** per floor, eight neighbours (-1: none), and per floor the first four's drops (a floor below, -1: none) */
  next: Int32Array;
  drop: Int32Array;
  /** steps to the nearest edge or wall, up to 6 */
  room: Uint8Array;
  /** what's solid, for sight: column c's from solid[c] up to solid[c + 1], each its bottom and top (2 a piece in spans) */
  solid: Int32Array;
  spans: Float32Array;
}

const DIRS: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
const PAIR: [number, number][] = [[0, 2], [0, 3], [1, 2], [1, 3]]; // the two straight neighbours a diagonal passes between

/** The floors of a set of solid triangles (world yards, 9 floats each) inside a box [minX, minY, minZ, maxX, maxY, maxZ]. */
export function insideOf(models: Float32Array[], box: [number, number, number, number, number, number]): Inside {
  const [minX, minY, minZ, maxX, maxY, maxZ] = box;
  const x0 = Math.ceil(maxX / CELL) * CELL, y0 = Math.ceil(maxY / CELL) * CELL;
  const rows = Math.ceil((x0 - minX) / CELL) + 1, cols = Math.ceil((y0 - minY) / CELL) + 1;
  // Every triangle's height range in each column it passes through.
  let size = 1 << 20, n = 0;
  let eCell = new Int32Array(size), eLo = new Float32Array(size), eHi = new Float32Array(size), eWalk = new Uint8Array(size);
  const add = (c: number, lo: number, hi: number, walk: number): void => {
    if (n === size) {
      size *= 2;
      const a = new Int32Array(size), b = new Float32Array(size), d = new Float32Array(size), e = new Uint8Array(size);
      a.set(eCell); b.set(eLo); d.set(eHi); e.set(eWalk);
      eCell = a; eLo = b; eHi = d; eWalk = e;
    }
    eCell[n] = c; eLo[n] = lo; eHi[n] = hi; eWalk[n++] = walk;
  };
  // Clipping a polygon (x, y, z triples, x and y in columns from the corner) to one side of a line on an axis.
  const clip = (p: number[], axis: 0 | 1, at: number, below: boolean): number[] => {
    const out: number[] = [];
    for (let i = 0; i < p.length; i += 3) {
      const j = (i + 3) % p.length, a = p[i + axis]! - at, b = p[j + axis]! - at;
      const ina = below ? a <= 0 : a >= 0, inb = below ? b <= 0 : b >= 0;
      if (ina) out.push(p[i]!, p[i + 1]!, p[i + 2]!);
      if (ina !== inb) { const t = a / (a - b); for (let k = 0; k < 3; k++) out.push(p[i + k]! + (p[j + k]! - p[i + k]!) * t); }
    }
    return out;
  };
  for (const T of models)
    for (let i = 0; i + 8 < T.length; i += 9) {
      const x = [T[i]!, T[i + 3]!, T[i + 6]!], y = [T[i + 1]!, T[i + 4]!, T[i + 7]!], z = [T[i + 2]!, T[i + 5]!, T[i + 8]!];
      if (Math.max(...x) < minX || Math.min(...x) > maxX || Math.max(...y) < minY || Math.min(...y) > maxY || Math.max(...z) < minZ || Math.min(...z) > maxZ) continue;
      const ux = x[1]! - x[0]!, uy = y[1]! - y[0]!, uz = z[1]! - z[0]!, vx = x[2]! - x[0]!, vy = y[2]! - y[0]!, vz = z[2]! - z[0]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
      if (len < 1e-9) continue;
      const walk = nz / len >= STEEPEST ? 1 : 0;
      // Rows run with falling x, columns with falling y.
      const p: number[] = [];
      for (let k = 0; k < 3; k++) p.push((x0 - x[k]!) / CELL, (y0 - y[k]!) / CELL, z[k]!);
      const r0 = Math.max(0, Math.floor(Math.min(p[0]!, p[3]!, p[6]!))), r1 = Math.min(rows - 1, Math.floor(Math.max(p[0]!, p[3]!, p[6]!)));
      for (let r = r0; r <= r1; r++) {
        const row = r0 === r1 ? p : clip(clip(p, 0, r, false), 0, r + 1, true);
        if (row.length < 9) continue;
        let kLo = Infinity, kHi = -Infinity;
        for (let q = 1; q < row.length; q += 3) { if (row[q]! < kLo) kLo = row[q]!; if (row[q]! > kHi) kHi = row[q]!; }
        const k0 = Math.max(0, Math.floor(kLo)), k1 = Math.min(cols - 1, Math.floor(kHi));
        for (let k = k0; k <= k1; k++) {
          const sq = k0 === k1 ? row : clip(clip(row, 1, k, false), 1, k + 1, true);
          if (sq.length < 9) continue;
          let lo = Infinity, hi = -Infinity;
          for (let q = 2; q < sq.length; q += 3) { if (sq[q]! < lo) lo = sq[q]!; if (sq[q]! > hi) hi = sq[q]!; }
          add(r * cols + k, lo, hi, walk);
        }
      }
    }
  // Columns: their solids from the bottom up, merged where they touch; a surface counts as walkable if any piece at its
  // top is.
  const total = rows * cols, first = new Int32Array(total + 1);
  for (let i = 0; i < n; i++) first[eCell[i]! + 1]!++;
  for (let c = 0; c < total; c++) first[c + 1]! += first[c]!;
  const at = first.slice(0, total), order = new Int32Array(n);
  for (let i = 0; i < n; i++) order[at[eCell[i]!]!++] = i;
  const cell: number[] = [], zs: number[] = [], ceil: number[] = [], start = new Int32Array(total + 1), spans: number[] = [], from = new Int32Array(total + 1);
  for (let c = 0; c < total; c++) {
    start[c] = cell.length; from[c] = spans.length / 2;
    const list = [...order.subarray(first[c]!, first[c + 1]!)].sort((a, b) => eLo[a]! - eLo[b]!);
    const solid: [number, number, number][] = []; // [bottom, top, walkable]
    for (const i of list) {
      const lo = eLo[i]!, hi = eHi[i]!, w = eWalk[i]!, last = solid[solid.length - 1];
      if (last && lo <= last[1] + 0.05) {
        if (Math.abs(hi - last[1]) <= 0.35) last[2] |= w; else if (hi > last[1]) last[2] = w;
        last[1] = Math.max(last[1], hi);
      } else solid.push([lo, hi, w]);
    }
    for (const [lo, hi] of solid) spans.push(lo, hi);
    solid.forEach(([, top, w], k) => { const roof = solid[k + 1]?.[0] ?? Infinity; if (w && roof - top >= TALL) { cell.push(c); zs.push(top); ceil.push(roof); } });
  }
  start[total] = cell.length; from[total] = spans.length / 2;
  const m = cell.length, next = new Int32Array(m * 8).fill(-1), drop = new Int32Array(m * 4).fill(-1);
  for (let i = 0; i < m; i++) {
    const r = (cell[i]! / cols) | 0, k = cell[i]! - r * cols;
    for (let d = 0; d < 4; d++) {
      const rr = r + DIRS[d]![0], kk = k + DIRS[d]![1];
      if (rr < 0 || kk < 0 || rr >= rows || kk >= cols) continue;
      const c = rr * cols + kk;
      let best = -1;
      for (let j = start[c]!; j < start[c + 1]!; j++) {
        if (Math.min(ceil[i]!, ceil[j]!) - Math.max(zs[i]!, zs[j]!) < TALL) continue;
        const dz = zs[j]! - zs[i]!;
        if (Math.abs(dz) <= STEP) { if (best < 0 || Math.abs(dz) < Math.abs(zs[best]! - zs[i]!)) best = j; } else if (dz < 0 && dz >= -DROP) drop[i * 4 + d] = j;
      }
      next[i * 8 + d] = best;
      if (best >= 0) drop[i * 4 + d] = -1;
    }
  }
  // Diagonals, only where both ways around the corner are open too.
  for (let i = 0; i < m; i++)
    for (let d = 0; d < 4; d++) {
      const [a, b] = PAIR[d]!, p = next[i * 8 + a]!, q = next[i * 8 + b]!;
      if (p < 0 || q < 0) continue;
      const via = next[p * 8 + b]!;
      if (via >= 0 && via === next[q * 8 + a]!) next[i * 8 + 4 + d] = via;
    }
  // How far each floor is from an edge.
  const room = new Uint8Array(m).fill(6);
  let edge: number[] = [];
  for (let i = 0; i < m; i++) for (let d = 0; d < 4; d++) if (next[i * 8 + d]! < 0) { room[i] = 0; edge.push(i); break; }
  for (let s = 1; s < 6; s++) { const more: number[] = []; for (const i of edge) for (let d = 0; d < 4; d++) { const j = next[i * 8 + d]!; if (j >= 0 && room[j]! > s) { room[j] = s; more.push(j); } } edge = more; }
  return { x0, y0, rows, cols, cell: Int32Array.from(cell), z: Float32Array.from(zs), start, next, drop, room, solid: from, spans: Float32Array.from(spans) };
}

/** The floor nearest a point, within `reach` yards (-1: none); with `among`, only floors it marks. */
export function floorAt(g: Inside, x: number, y: number, z: number, reach = 3, among?: Uint8Array): number {
  const r0 = Math.floor((g.x0 - x) / CELL), k0 = Math.floor((g.y0 - y) / CELL), span = Math.ceil(reach / CELL);
  let best = -1, bd = Infinity;
  for (let r = Math.max(0, r0 - span); r <= Math.min(g.rows - 1, r0 + span); r++)
    for (let k = Math.max(0, k0 - span); k <= Math.min(g.cols - 1, k0 + span); k++) {
      const c = r * g.cols + k, flat = Math.hypot(r - r0, k - k0) * CELL;
      for (let i = g.start[c]!; i < g.start[c + 1]!; i++) {
        if (among && !among[i]) continue;
        const d = Math.hypot(flat, (g.z[i]! - z) * 1.5);
        if (d < bd && d <= reach) { bd = d; best = i; }
      }
    }
  return best;
}
/** A floor's place in world yards. */
export const placeOf = (g: Inside, i: number): [number, number, number] => {
  const r = (g.cell[i]! / g.cols) | 0, k = g.cell[i]! - r * g.cols;
  return [g.x0 - (r + 0.5) * CELL, g.y0 - (k + 0.5) * CELL, g.z[i]!];
};

/** Shuts a door the game keeps closed: nothing leads onto the floors within some yards of it any more. */
export function shut(g: Inside, [x, y, z]: [number, number, number], yards = 5): void {
  const closed = new Uint8Array(g.cell.length);
  for (let i = 0; i < closed.length; i++) { const p = placeOf(g, i); if (Math.hypot(p[0] - x, p[1] - y) <= yards && Math.abs(p[2] - z) < 6) closed[i] = 1; }
  for (const links of [g.next, g.drop]) for (let i = 0; i < links.length; i++) if (links[i]! >= 0 && closed[links[i]!]) links[i] = -1;
}

/** Every floor that can be walked to (or dropped to) from one: 1. */
export function reachable(g: Inside, from: number): Uint8Array {
  const ok = new Uint8Array(g.cell.length), todo = [from];
  ok[from] = 1;
  while (todo.length) {
    const i = todo.pop()!;
    for (let d = 0; d < 12; d++) { const j = d < 8 ? g.next[i * 8 + d]! : g.drop[i * 4 + d - 8]!; if (j >= 0 && !ok[j]) { ok[j] = 1; todo.push(j); } }
  }
  return ok;
}
/** Marks every floor that can be walked to and from this one (no drops). */
export function markWalk(g: Inside, floor: number, seen: Uint8Array): void {
  const queue = [floor];
  seen[floor] = 1;
  for (let i; (i = queue.pop()) !== undefined;) for (let d = 0; d < 8; d++) { const j = g.next[i * 8 + d]!; if (j >= 0 && !seen[j]) { seen[j] = 1; queue.push(j); } }
}
/** Jumps to and from a floor no walk joins to the entrance: from the nearest edges that can be reached (up to LEAP yards
 *  across, HOP up at most), and back out the same way when there's none (a pit's rim, or a long fall that ends in water).
 *  False: it can't be reached. */
const LEAP = 5, HOP = 1.6, FALL = 60; // yards
export function leapTo(g: Inside, door: number, floor: number): boolean {
  const span = Math.ceil(LEAP / CELL);
  const jump = (from: Uint8Array, to: Uint8Array, down: number): boolean => {
    let best = Infinity, links: [number, number, number][] = [];
    for (let i = 0; i < from.length; i++) {
      if (!from[i] || g.room[i]! > 1) continue;
      const slot = [0, 1, 2, 3].find((d) => g.drop[i * 4 + d]! < 0);
      if (slot === undefined) continue;
      const r = (g.cell[i]! / g.cols) | 0, k = g.cell[i]! - r * g.cols;
      let near = Infinity, there = -1;
      for (let rr = Math.max(0, r - span); rr <= Math.min(g.rows - 1, r + span); rr++)
        for (let kk = Math.max(0, k - span); kk <= Math.min(g.cols - 1, k + span); kk++) {
          const flat = Math.hypot(rr - r, kk - k) * CELL, c = rr * g.cols + kk;
          if (flat > LEAP) continue;
          for (let j = g.start[c]!; j < g.start[c + 1]!; j++) {
            const fall = g.z[i]! - g.z[j]!, far = flat + Math.abs(fall);
            if (to[j] && !from[j] && fall >= -HOP && fall <= down && far < near) { near = far; there = j; }
          }
        }
      if (near > best + 0.5) continue;
      best = Math.min(best, near); links.push([i * 4 + slot, there, near]);
    }
    links = links.filter((l) => l[2] <= best + 0.5);
    for (const [at, j] of links) g.drop[at] = j;
    return links.length > 0;
  };
  const ok = reachable(g, door);
  if (!ok[floor] && !jump(ok, reachable(g, floor), JUMP)) return false;
  const part = reachable(g, floor);
  if (!part[door]) jump(part, reachable(g, door), FALL);
  return true;
}
/** Yards on foot from the nearest of some floors to every floor (Infinity: further than `max`). */
export function spread(g: Inside, from: Iterable<number>, max = 400): Float32Array {
  const d = new Float32Array(g.cell.length).fill(Infinity);
  let edge = [...new Set(from)];
  for (const f of edge) d[f] = 0;
  for (let s = CELL; edge.length && s < max; s += CELL) {
    const more: number[] = [];
    for (const i of edge) for (let k = 0; k < 4; k++) { const j = g.next[i * 8 + k]!; if (j >= 0 && d[j] === Infinity) { d[j] = s; more.push(j); } }
    edge = more;
  }
  return d;
}
/** The floors within some yards on foot of one. */
export function around(g: Inside, from: number, yards: number): number[] {
  const max = yards / CELL, seen = new Map([[from, 0]]), todo: [number, number][] = [[from, 0]];
  for (let h = 0; h < todo.length; h++) {
    const [i, s] = todo[h]!;
    if (s >= max) continue;
    for (let d = 0; d < 8; d++) {
      const j = g.next[i * 8 + d]!, t = s + (d < 4 ? 1 : Math.SQRT2);
      if (j >= 0 && t <= max && !(seen.get(j)! <= t)) { seen.set(j, t); todo.push([j, t]); }
    }
  }
  return [...seen.keys()];
}

/** The floors in sight within some yards of one: nothing solid between two pairs of eyes, and no more than LEVEL yards higher
 *  or lower (a mob notices no one on another storey). */
const EYES = 1.7, LEVEL = 6; // yards
export function inSight(g: Inside, from: number, yards: number): number[] {
  const r0 = (g.cell[from]! / g.cols) | 0, k0 = g.cell[from]! - r0 * g.cols, z0 = g.z[from]! + EYES, span = Math.floor(yards / CELL), out: number[] = [];
  const clear = (r: number, k: number, z: number): boolean => {
    const n = Math.max(Math.abs(r - r0), Math.abs(k - k0));
    for (let s = 1; s < n; s++) {
      const c = Math.round(r0 + ((r - r0) * s) / n) * g.cols + Math.round(k0 + ((k - k0) * s) / n), h = z0 + ((z - z0) * s) / n;
      for (let i = g.solid[c]!; i < g.solid[c + 1]!; i++) if (g.spans[i * 2]! <= h && g.spans[i * 2 + 1]! >= h) return false;
    }
    return true;
  };
  for (let r = Math.max(0, r0 - span); r <= Math.min(g.rows - 1, r0 + span); r++)
    for (let k = Math.max(0, k0 - span); k <= Math.min(g.cols - 1, k0 + span); k++) {
      const flat = Math.hypot(r - r0, k - k0) * CELL, c = r * g.cols + k;
      if (flat > yards) continue;
      for (let i = g.start[c]!; i < g.start[c + 1]!; i++) {
        const dz = g.z[i]! - g.z[from]!;
        if (Math.abs(dz) <= LEVEL && Math.hypot(flat, dz) <= yards && clear(r, k, g.z[i]! + EYES)) out.push(i);
      }
    }
  return out;
}

/** The quickest way from a floor: seconds to every floor it reaches, and the floor before each. Walking close to a wall
 *  costs a little extra, so ways keep to the middle; `step` adds the seconds stepping from one floor onto the next costs
 *  (mobs that notice you there). Stops once every target is reached. */
export function quickest(g: Inside, from: number, targets: Iterable<number>, speed: number, step: (i: number, j: number) => number): { secs: Float32Array; prev: Int32Array } {
  const n = g.cell.length, secs = new Float32Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), left = new Set(targets);
  // A binary heap on typed arrays (grown when full).
  let ids = new Int32Array(1 << 17), keys = new Float32Array(1 << 17), size = 0;
  const push = (id: number, key: number): void => {
    if (size === ids.length) { const a = new Int32Array(size * 2), b = new Float32Array(size * 2); a.set(ids); b.set(keys); ids = a; keys = b; }
    let i = size++;
    while (i > 0) { const p = (i - 1) >> 1; if (keys[p]! <= key) break; ids[i] = ids[p]!; keys[i] = keys[p]!; i = p; }
    ids[i] = id; keys[i] = key;
  };
  secs[from] = 0;
  push(from, 0);
  while (size) {
    const id = ids[0]!, key = keys[0]!;
    size--;
    if (size) {
      const last = ids[size]!, lk = keys[size]!;
      let i = 0;
      for (;;) { let c = i * 2 + 1; if (c >= size) break; if (c + 1 < size && keys[c + 1]! < keys[c]!) c++; if (keys[c]! >= lk) break; ids[i] = ids[c]!; keys[i] = keys[c]!; i = c; }
      ids[i] = last; keys[i] = lk;
    }
    if (key > secs[id]!) continue;
    if (left.delete(id) && !left.size) break;
    for (let d = 0; d < 12; d++) {
      const j = d < 8 ? g.next[id * 8 + d]! : g.drop[id * 4 + d - 8]!;
      if (j < 0) continue;
      const yards = d < 4 ? CELL : d < 8 ? CELL * Math.SQRT2 : 6; // a drop: as much as a few steps
      const t = Math.fround(key + (yards * (g.room[j]! < 3 ? 1.6 - g.room[j]! * 0.2 : 1)) / speed + step(id, j));
      if (t < secs[j]!) { secs[j] = t; prev[j] = id; push(j, t); }
    }
  }
  return { secs, prev };
}
