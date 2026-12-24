// The models placed in the world (WMOs: caves, mines, buildings, bridges), read from WoW Forever's own client files:
//   obj0 ADT (one per tile, listed in the WDT next to the root ADT): MODF, where each model is placed on the tile;
//   WMO root: MOHD (how many groups) and GFID (each group's file);
//   WMO group: MOGP, holding MOPY (each triangle's flags; MPY2 in models saved lately, with wider fields), MOVI (triangle
//   corners) and MOVT (vertices).
// A model's vertices are in its own yards, z up; a placement turns them into world yards: its position is
// (W - pos.z, W - pos.x, pos.y) with W = 32 tiles, and it turns about the vertical by its yaw + 180°. Checked against
// 1.12's ore spawns: on three tiles every one stands either on the terrain or on a placed model's floor.
import { TILE } from './terrain.ts';

export interface Placement {
  /** the same model on several tiles is one placement */
  uid: number;
  /** the WMO root's file id */
  file: number;
  /** position, world yards */
  x: number;
  y: number;
  z: number;
  /** turn about the vertical, radians */
  yaw: number;
  scale: number;
  /** tilted about the other axes (not applied: none of the placements checked are) */
  tilted: boolean;
  /** the placed model's bounds, world yards: [minX, minY, minZ, maxX, maxY, maxZ] */
  box: [number, number, number, number, number, number];
}

const tag = (b: Buffer, o: number): string => b.toString('latin1', o, o + 4).split('').reverse().join('');
function chunks(b: Buffer, start = 0, end = b.length): Map<string, [number, number][]> {
  const m = new Map<string, [number, number][]>();
  for (let o = start; o + 8 <= end;) {
    const id = tag(b, o), n = b.readUInt32LE(o + 4);
    const list = m.get(id) ?? [];
    list.push([o + 8, n]);
    m.set(id, list);
    o += 8 + n;
  }
  return m;
}

/** Each terrain tile's obj0 file (the models and doodads placed on it): [column, row, file id]. */
export function readObjFiles(wdt: Buffer): [number, number, number][] {
  const maid = chunks(wdt).get('MAID')?.[0];
  if (!maid) throw new Error('WDT without MAID');
  const out: [number, number, number][] = [];
  for (let i = 0; i < 4096; i++) {
    const obj = wdt.readUInt32LE(maid[0] + i * 32 + 4);
    if (obj) out.push([i % 64, Math.floor(i / 64), obj]);
  }
  return out;
}

/** The models an obj0 file places (by file id; a placement named by path instead is skipped). */
export function readPlacements(obj0: Buffer): Placement[] {
  const modf = chunks(obj0).get('MODF')?.[0];
  if (!modf) return [];
  const W = 32 * TILE, out: Placement[] = [];
  for (let o = modf[0]; o + 64 <= modf[0] + modf[1]; o += 64) {
    const flags = obj0.readUInt16LE(o + 56);
    if (!(flags & 0x8)) continue; // named in MWMO rather than by file id
    const f = (k: number): number => obj0.readFloatLE(o + k);
    const xs = [W - f(40), W - f(52)], ys = [W - f(32), W - f(44)], zs = [f(36), f(48)];
    out.push({
      box: [Math.min(...xs), Math.min(...ys), Math.min(...zs), Math.max(...xs), Math.max(...ys), Math.max(...zs)],
      uid: obj0.readUInt32LE(o + 4), file: obj0.readUInt32LE(o),
      x: W - f(16), y: W - f(8), z: f(12),
      yaw: ((f(24) + 180) * Math.PI) / 180,
      scale: (obj0.readUInt16LE(o + 62) || 1024) / 1024,
      tilted: Math.abs(f(20)) > 0.5 || Math.abs(f(28)) > 0.5,
    });
  }
  return out;
}

/** The one model a map without terrain is (an indoor dungeon), from its WDT. */
export function readWorldModel(wdt: Buffer): Placement | null {
  const modf = chunks(wdt).get('MODF')?.[0];
  if (!modf || modf[1] < 64) return null;
  const [o] = modf;
  // Unlike a model on terrain it stands at the map's origin; its box isn't used.
  return { uid: 0, file: wdt.readUInt32LE(o), x: 0, y: 0, z: 0, yaw: ((wdt.readFloatLE(o + 24) + 180) * Math.PI) / 180, scale: 1, tilted: false, box: [0, 0, 0, 0, 0, 0] };
}

/** A WMO root's id (WMOID in the client's tables), each group's box in model yards [minX, minY, minZ, maxX, maxY, maxZ], and
 *  which groups are out in the open. */
export function readRoot(root: Buffer): { id: number; groups: [number, number, number, number, number, number][]; open: boolean[] } {
  const c = chunks(root), mohd = c.get('MOHD')?.[0], mogi = c.get('MOGI')?.[0];
  if (!mohd || !mogi) return { id: 0, groups: [], open: [] };
  const count = Math.floor(mogi[1] / 32);
  const f = (k: number, j: number): number => root.readFloatLE(mogi[0] + k * 32 + j * 4);
  return { id: root.readUInt32LE(mohd[0] + 32), groups: Array.from({ length: count }, (_, k) => [f(k, 1), f(k, 2), f(k, 3), f(k, 4), f(k, 5), f(k, 6)]), open: Array.from({ length: count }, (_, k) => !!(root.readUInt32LE(mogi[0] + k * 32) & 8)) };
}

/** A WMO root's group files. */
export function readGroups(root: Buffer): number[] {
  const c = chunks(root), mohd = c.get('MOHD')?.[0], gfid = c.get('GFID')?.[0];
  if (!mohd || !gfid) return [];
  const n = root.readUInt32LE(mohd[0] + 4), out: number[] = [];
  for (let i = 0; i < n && i * 4 < gfid[1]; i++) { const id = root.readUInt32LE(gfid[0] + i * 4); if (id) out.push(id); }
  return out;
}

/** A group's own box, model yards [minX, minY, minZ, maxX, maxY, maxZ]. */
export function readGroupBox(group: Buffer): number[] {
  const mogp = chunks(group).get('MOGP')?.[0];
  return mogp ? [0, 1, 2, 3, 4, 5].map((k) => group.readFloatLE(mogp[0] + 12 + k * 4)) : [0, 0, 0, 0, 0, 0];
}

/** A group's solid triangles (ones a character collides with), 9 floats each: three corners, model yards. */
export function readTriangles(group: Buffer): Float32Array {
  const mogp = chunks(group).get('MOGP')?.[0];
  if (!mogp) return new Float32Array(0);
  const sub = chunks(group, mogp[0] + 0x44, mogp[0] + mogp[1]);
  const mpy2 = sub.get('MPY2')?.[0], mopy = mpy2 ?? sub.get('MOPY')?.[0], movi = sub.get('MOVI')?.[0], movt = sub.get('MOVT')?.[0];
  if (!mopy || !movi || !movt) return new Float32Array(0);
  const each = mpy2 ? 4 : 2, none = mpy2 ? 0xffff : 0xff;
  const n = Math.min(movi[1] / 6, mopy[1] / each), out: number[] = [];
  for (let t = 0; t < n; t++) {
    const o = mopy[0] + t * each, flags = mpy2 ? group.readUInt16LE(o) : group.readUInt8(o), material = mpy2 ? group.readUInt16LE(o + 2) : group.readUInt8(o + 1);
    if (flags & 0x04) continue; // detail: drawn, but nothing collides with it
    if (!(flags & 0x08) && material === none) continue; // neither solid nor drawn
    for (let k = 0; k < 3; k++) {
      const v = group.readUInt16LE(movi[0] + (t * 3 + k) * 2);
      out.push(group.readFloatLE(movt[0] + v * 12), group.readFloatLE(movt[0] + v * 12 + 4), group.readFloatLE(movt[0] + v * 12 + 8));
    }
  }
  return Float32Array.from(out);
}

/** A placement's triangles in world yards. */
export function place(tris: Float32Array, p: Placement): Float32Array {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), out = new Float32Array(tris.length);
  for (let i = 0; i < tris.length; i += 3) {
    const x = tris[i]! * p.scale, y = tris[i + 1]! * p.scale;
    out[i] = p.x + c * x - s * y;
    out[i + 1] = p.y + s * x + c * y;
    out[i + 2] = p.z + tris[i + 2]! * p.scale;
  }
  return out;
}
