// Travel across a zone's terrain grid (lib/terrain.ts), the way a player rides it without tricks:
//   - ride over ground no steeper than MAX_SLOPE; steep-but-rideable ground and narrow ledges cost extra, so routes
//     keep to comfortable ground;
//   - swim through water deep enough to swim (slower), and climb out only where the shore is rideable;
//   - drop down a cliff only when the fall costs at most the allowed share of health (fall damage in 1.12 is a share of
//     maximum health: none under 14.57 yards, then 1.8% a yard); landing in deep water costs nothing. A drop is one way:
//     nothing climbs back up it;
//   - never through holes or outside the terrain, unless the models placed in the world are given (lib/floors.ts):
//     then a cave mouth's floor stands in for the hole, and cave, mine and upper floors are travelled like the ground.
//     The ground and a model's own floors meet only at a hole (a cave mouth), never through rock.
//   - keep clear of mobs that attack (when given): riding through one's aggro radius costs a fight (it chases, dazes and
//     dismounts you: its health at REF_DPS, then remounting), so a path goes around a camp when going around is quicker.
import type { HostileFile } from '../../shared/types.d.ts';
import type { Floors } from './floors.ts';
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
  /** seconds lost to mobs on the way (see danger), and the health of the ordinary ones fought in them */
  mob: number;
  mobHp: number;
}

/** How far (yards) a mob of this level notices a level-60 player: 20 yards at the same level, a yard less for each level
 *  below, a yard more for each above (never under 5). */
export const aggroRadius = (level: number): number => Math.max(5, 20 + level - 60);
/** What a mob costs a rider who passes through its aggro radius: it chases, dazes and dismounts, so it's fought (its
 *  health at REF_DPS, the damage a second paths and loops are worked out at; a page rescales to its own), then the rider
 *  remounts, elites the same. A mob that would overwhelm the rider (more damage before it dies than REF_HEALTH) can't be
 *  fought: its aggro circle is a wall that paths go around (WALL_SECS a yard, unless there's no other way). */
export const REF_DPS = 350, REF_HEALTH = 5000, REMOUNT_SECS = 3, WALL_SECS = 120;
/** Damage taken from a pull of [health, damage a second] mobs at this DPS: killed one at a time in the order that takes
 *  least (the most damage a second of fighting first), each hitting until it's dead. */
export function pullDamage(list: [number, number][], dps = REF_DPS): number {
  let t = 0, dmg = 0;
  for (const [hp, d] of [...list].sort((a, b) => b[1] / Math.max(1, b[0]) - a[1] / Math.max(1, a[0]))) { t += hp / dps; dmg += d * t; }
  return dmg;
}

/** Each square's cost for mobs, a yard: seconds (secs) and the health fought (hp). A mob adds its pass cost spread over
 *  its aggro circle's width, so riding straight through costs the whole fight and clipping its edge a share. Overlapping
 *  mobs add up. */
export interface MobCost { secs: Float32Array; hp: Float32Array }
export function danger(g: ZoneGrid, mobs: HostileFile[string]): MobCost {
  const secs = new Float32Array(g.rows * g.cols), hpYard = new Float32Array(g.rows * g.cols);
  for (const [px, py, level, hp, , dps] of mobs) {
    const wall = pullDamage([[hp, dps]]) > REF_HEALTH;
    const R = aggroRadius(level), perYard = wall ? WALL_SECS : (hp / REF_DPS + REMOUNT_SECS) / (2 * R), hpPer = wall ? 0 : hp / (2 * R);
    const r0 = (py / 100) * g.rows, k0 = (px / 100) * g.cols, span = Math.ceil(R / UNIT);
    for (let r = Math.max(0, Math.floor(r0) - span); r <= Math.min(g.rows - 1, Math.floor(r0) + span); r++)
      for (let k = Math.max(0, Math.floor(k0) - span); k <= Math.min(g.cols - 1, Math.floor(k0) + span); k++)
        if (Math.hypot(r + 0.5 - r0, k + 0.5 - k0) * UNIT <= R) { secs[r * g.cols + k]! += perYard; hpYard[r * g.cols + k]! += hpPer; }
  }
  return { secs, hp: hpYard };
}

/** What each square is for travel: 0 out of bounds, 1 ground, 2 steep-but-rideable ground, 3 swim, 4 too steep. */
const bySlope = (s: number): number => (s > MAX_SLOPE ? 4 : s > EASY_SLOPE ? 2 : 1);
export function classify(g: ZoneGrid, floors?: Floors): Uint8Array {
  const out = new Uint8Array(g.rows * g.cols);
  for (let r = 0; r < g.rows; r++)
    for (let k = 0; k < g.cols; k++) {
      const i = r * g.cols + k;
      if (!g.known[i]) continue;
      if (g.hole[i]) { const m = floors?.mouth[i]; if (m !== undefined && !Number.isNaN(m)) out[i] = bySlope(floors!.mouthSlope[i]!); continue; }
      const w = g.water[i]!;
      if (!Number.isNaN(w) && w - g.centre[i]! > SWIM_DEPTH) { out[i] = 3; continue; }
      const s = steepness(g, r, k);
      out[i] = s > MAX_SLOPE ? 4 : s > EASY_SLOPE ? 2 : 1;
    }
  return out;
}

/** The level a traveller stands at on a node: the water surface when swimming, a cave mouth's floor over a hole, a
 *  model floor (nodes after the grid's squares), else the ground. */
export function levelOf(g: ZoneGrid, kind: Uint8Array, floors: Floors | undefined, i: number): number {
  const n = g.rows * g.cols;
  if (i >= n) return floors!.level[i - n]!;
  return kind[i] === 3 ? g.water[i]! : g.hole[i] ? floors!.mouth[i]! : g.centre[i]!;
}
/** What each extra floor is for travel (as classify: 1 ground, 2 steep, 4 too steep). */
export function floorKinds(floors: Floors): Uint8Array { return Uint8Array.from(floors.slope, bySlope); }

const N8: [number, number, number][] = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [1, 1, Math.SQRT2]];

/**
 * A traveller over one zone: travel(from, targets, radius, maxFall) gives the leg to every target square within
 * `radius` yards of riding, and prev, each square's previous square on the way (to draw a path). Its buffers are
 * reused from one search to the next (only the squares a search touched are reset).
 */
export function traveller(g: ZoneGrid, kind: Uint8Array, floors?: Floors, mobCost?: MobCost): (from: number, targets: Set<number>, radius: number, maxFall: number) => { legs: Map<number, Leg>; prev: Int32Array } {
  const cells = g.rows * g.cols, extra = floors ? floors.cell.length : 0, n = cells + extra;
  // Every node's kind and level: the grid's squares, then the extra floors.
  const kindOf = new Uint8Array(n), lvl = new Float32Array(n);
  kindOf.set(kind);
  if (floors) kindOf.set(floorKinds(floors), cells);
  for (let i = 0; i < n; i++) if (kindOf[i]) lvl[i] = levelOf(g, kind, floors, i);
  const cellOf = (i: number): number => (i < cells ? i : floors!.cell[i - cells]!);
  // A model's floor (an extra floor, or a cave mouth's over a hole) and the ground meet only at a hole.
  const model = (i: number): boolean => i >= cells || g.hole[i] === 1;
  const time = new Float64Array(n).fill(Infinity);
  const ground = new Float32Array(n), swim = new Float32Array(n), drop = new Float32Array(n), mob = new Float32Array(n), mobHp = new Float32Array(n);
  // How far the traveller has been falling on reaching a node: steep steps down in a row are one fall.
  const falling = new Float32Array(n);
  const prev = new Int32Array(n).fill(-1);
  const narrow = new Uint8Array(n);
  for (let r = 0; r < g.rows; r++) for (let k = 0; k < g.cols; k++) if (kind[r * g.cols + k] !== 3 && tight(kind, g, r, k)) narrow[r * g.cols + k] = 1;
  const touched: number[] = [];
  const near: number[] = [];
  return (from, targets, radius, maxFall) => {
    for (const i of touched) { time[i] = Infinity; prev[i] = -1; }
    touched.length = 0;
    const heap = new Heap();
    time[from] = 0;
    ground[from] = swim[from] = drop[from] = falling[from] = mob[from] = mobHp[from] = 0;
    touched.push(from);
    heap.push(from, 0);
    const found = new Map<number, Leg>();
    const limit = radius / RIDE;
    while (heap.size) {
      const [i, t] = heap.pop();
      if (t > time[i]!) continue;
      if (t > limit) break;
      if (targets.has(i) && i !== from) found.set(i, { ground: ground[i]!, swim: swim[i]!, drop: drop[i]!, mob: mob[i]!, mobHp: mobHp[i]! });
      const ci = cellOf(i), r = (ci / g.cols) | 0, k = ci - r * g.cols;
      const here = lvl[i]!, ki = kindOf[i]!, mi = model(i);
      for (const [dr, dk, d] of N8) {
        const rr = r + dr, kk = k + dk;
        if (rr < 0 || kk < 0 || rr >= g.rows || kk >= g.cols) continue;
        const cj = rr * g.cols + kk;
        // The nodes on that square this one can reach: its ground (or mouth) and its extra floors.
        near.length = 0;
        if (kindOf[cj]) near.push(cj);
        if (floors) for (let e = floors.start[cj]!; e < floors.start[cj + 1]!; e++) near.push(cells + e);
        const run = d * UNIT;
        const meet = g.hole[ci] === 1 || g.hole[cj] === 1;
        // Falling lands on the first floor below; riding goes to any floor within a rideable step.
        let landing = -1;
        for (const j of near) if (lvl[j]! < here && (landing < 0 || lvl[j]! > lvl[landing]!) && (meet || model(j) === mi)) landing = j;
        for (const j of near) {
          if (!meet && model(j) !== mi) continue;
          const kj = kindOf[j]!;
          const dz = lvl[j]! - here;
          const over = -dz / run > MAX_SLOPE; // a step down steeper than anyone can ride: falling
          if (over && j !== landing) continue;
          // A cliff face (too steep to stand on) is only ever fallen down: never ridden onto, along or up out of.
          if ((kj === 4 || ki === 4) && !over && !(ki === 4 && kj !== 4 && dz <= 0)) continue; // (landing off it is fine)
          let fall = 0;
          if (dz > 0) {
            if (dz / run > MAX_SLOPE) continue; // too steep to ride up (or to climb out of the water)
          } else if (over) {
            // Over the edge: this fall carries on from any fall before it. Deep water ends it safely; ground only within
            // the allowed fall.
            fall = falling[i]! - dz;
            if (kj !== 3 && fall > maxFall) continue;
          }
          const swimming = ki === 3 && kj === 3;
          // Comfort: steep-but-rideable ground and a ledge (too few rideable neighbours) cost more.
          const dm = mobCost ? run * mobCost.secs[cellOf(j)]! : 0;
          const dt = (run / (swimming ? SWIM : RIDE)) * (kj === 2 ? 1.3 : 1) * (narrow[j] ? 1.5 : 1) + dm;
          const nt = t + dt;
          if (nt < time[j]!) {
            if (time[j] === Infinity) touched.push(j);
            time[j] = nt;
            ground[j] = ground[i]! + (swimming ? 0 : run);
            swim[j] = swim[i]! + (swimming ? run : 0);
            drop[j] = Math.max(drop[i]!, fall);
            mob[j] = mob[i]! + dm;
            mobHp[j] = mobHp[i]! + (mobCost ? run * mobCost.hp[cellOf(j)]! : 0);
            falling[j] = kj === 3 ? 0 : fall; // riding on (fall 0) or landing in water ends a fall
            prev[j] = i;
            heap.push(j, nt);
          }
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
export function standAt(g: ZoneGrid, kind: Uint8Array, r: number, k: number, floors?: Floors, z?: number): number | null {
  // A node with a known height (an ore vein in a mine) is gathered from the floor nearest that height.
  if (floors && z !== undefined) {
    const cells = g.rows * g.cols, ek = floorKinds(floors);
    let pick: number | null = null, score = 6;
    for (let dr = -1; dr <= 1; dr++)
      for (let dk = -1; dk <= 1; dk++) {
        const rr = r + dr, kk = k + dk;
        if (rr < 0 || kk < 0 || rr >= g.rows || kk >= g.cols) continue;
        const c = rr * g.cols + kk, opts: number[] = [];
        if (kind[c] && kind[c] !== 4) opts.push(c);
        for (let e = floors.start[c]!; e < floors.start[c + 1]!; e++) if (ek[e] !== 4) opts.push(cells + e);
        for (const i of opts) { const sc = Math.abs(levelOf(g, kind, floors, i) - z) + Math.hypot(dr, dk) * 0.1; if (sc < score) { score = sc; pick = i; } }
      }
    if (pick !== null) return pick;
  }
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
