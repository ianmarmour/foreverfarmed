// The floors of placed models (client/models.ts: caves, mines, buildings, bridges) on a zone's grid, for travel:
//   - a model floor within a step of the ground is the ground (a building's floor, a bridge's ends);
//   - a model floor over a hole in the ground (a cave mouth) stands in for it;
//   - every other model floor is a floor of its own on that square: a cave or mine floor under the hills, an upper
//     storey, a bridge's span. These are extra travel nodes after the grid's squares.
// A floor is a triangle facing up (by its corner order) no steeper than STEEPEST; each is sampled at five points in
// every square it covers (the centre and four quarters), so a narrow tunnel's triangles still reach their squares.
import { UNIT, type ZoneGrid } from './terrain.ts';

const STEEPEST = Math.tan((60 * Math.PI) / 180); // steeper than this is a wall
const SAME_FLOOR = 1.5; // yards: heights this close on a square are one floor
const STEP = 2.5; // yards: a model floor this close to the ground is the ground
const MOUTH = 8; // yards: a model floor this close to the ground at a hole stands in for the missing ground

export interface Floors {
  /** extra floors: their square, height and steepness (rise over run) */
  cell: Int32Array;
  level: Float32Array;
  slope: Float32Array;
  /** extra floors of square c: from start[c] up to start[c + 1] */
  start: Int32Array;
  /** per square: a model floor standing in for a hole in the ground (NaN: none), and its steepness */
  mouth: Float32Array;
  mouthSlope: Float32Array;
}

export function zoneFloors(g: ZoneGrid, models: Iterable<Float32Array>): Floors {
  const [, , maxX, maxY] = g.box;
  // Grid squares are UNIT yards on the world lattice from the box's north-west corner (as zoneGrid lays them out).
  const r0 = Math.floor(maxX / UNIT), c0 = Math.floor(maxY / UNIT);
  const found = new Map<number, [number, number][]>(); // square -> [height, steepness]
  const Q = [[0.5, 0.5], [0.25, 0.25], [0.25, 0.75], [0.75, 0.25], [0.75, 0.75]];
  for (const T of models)
    for (let i = 0; i + 8 < T.length; i += 9) {
      const ax = T[i]!, ay = T[i + 1]!, az = T[i + 2]!, bx = T[i + 3]!, by = T[i + 4]!, bz = T[i + 5]!, cx = T[i + 6]!, cy = T[i + 7]!, cz = T[i + 8]!;
      // Normal: (b - a) × (c - a). A floor faces up.
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nz <= 0) continue;
      const slope = Math.hypot(nx, ny) / nz;
      if (slope > STEEPEST) continue;
      // Squares the triangle covers: rows run south from maxX, columns east from maxY.
      const rMin = Math.max(0, r0 - Math.ceil(Math.max(ax, bx, cx) / UNIT)), rMax = Math.min(g.rows - 1, r0 - Math.floor(Math.min(ax, bx, cx) / UNIT));
      const kMin = Math.max(0, c0 - Math.ceil(Math.max(ay, by, cy) / UNIT)), kMax = Math.min(g.cols - 1, c0 - Math.floor(Math.min(ay, by, cy) / UNIT));
      if (rMin > rMax || kMin > kMax) continue;
      const d0 = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(d0) < 1e-9) continue;
      for (let r = rMin; r <= rMax; r++)
        for (let k = kMin; k <= kMax; k++) {
          for (const [fr, fk] of Q) {
            const x = (r0 - r - fr!) * UNIT, y = (c0 - k - fk!) * UNIT;
            const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d0, l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d0, l3 = 1 - l1 - l2;
            if (l1 < 0 || l2 < 0 || l3 < 0) continue;
            const at = r * g.cols + k, list = found.get(at) ?? [];
            list.push([l1 * az + l2 * bz + l3 * cz, slope]);
            found.set(at, list);
          }
        }
    }
  const n = g.rows * g.cols;
  const mouth = new Float32Array(n).fill(NaN), mouthSlope = new Float32Array(n);
  const extra: [number, number, number][] = []; // [square, height, steepness]
  for (const [at, list] of found) {
    if (!g.known[at]) continue;
    // One floor per height band: the highest point of a band (a floor's samples differ a little across the square).
    list.sort((a, b) => a[0] - b[0]);
    const floors: [number, number][] = [];
    for (const [h, s] of list) {
      const last = floors[floors.length - 1];
      if (last && h - last[0] <= SAME_FLOOR) { last[0] = h; last[1] = Math.min(last[1], s); } else floors.push([h, s]);
    }
    const ground = g.centre[at]!;
    let mouthAt = -1;
    if (g.hole[at]) {
      // The model floor nearest the missing ground stands in for it.
      let best = MOUTH;
      floors.forEach(([h], j) => { if (Math.abs(h - ground) <= best) { best = Math.abs(h - ground); mouthAt = j; } });
      if (mouthAt >= 0) { mouth[at] = floors[mouthAt]![0]; mouthSlope[at] = floors[mouthAt]![1]; }
    }
    floors.forEach(([h, s], j) => {
      if (j === mouthAt) return;
      if (!g.hole[at] && Math.abs(h - ground) <= STEP) return; // it is the ground
      extra.push([at, h, s]);
    });
  }
  extra.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const start = new Int32Array(n + 1);
  for (const [at] of extra) start[at + 1]!++;
  for (let i = 0; i < n; i++) start[i + 1]! += start[i]!;
  return {
    cell: Int32Array.from(extra, (e) => e[0]), level: Float32Array.from(extra, (e) => e[1]), slope: Float32Array.from(extra, (e) => e[2]),
    start, mouth, mouthSlope,
  };
}
