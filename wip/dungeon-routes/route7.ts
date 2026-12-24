import fs from 'node:fs'; import zlib from 'node:zlib'; import { solids } from './geo.ts'; import { CELL, insideOf, floorAt, placeOf, walkFrom, type Inside } from '/home/user/foreverfarmed/src/pipeline/lib/inside.ts';
const R = '/home/user/foreverfarmed/', S = '/tmp/claude-0/s/701218315354/scratchpad/dg/', J = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
const C = JSON.parse(zlib.gunzipSync(fs.readFileSync(R + 'source/classic.json.gz')).toString()), D = J(R + 'public/data/dungeons.json'), mobs = new Map<number, any>(J(R + 'public/data/loot/mobs.json').map((m: any) => [m[0], m])), dt = J(R + 'state/src/droptables/shared.json').mobs, cm = J(S + 'cm.json');
const kills = (id: number): number => dt[id]?.buckets?.['5']?.kills ?? 0;
const ENC = new Map<number, [number, string][]>(); for (const l of fs.readFileSync(S + 'DungeonEncounter.csv', 'utf8').split('\n').slice(1)) { const c = l.match(/("([^"]*)"|[^,]*)(,|$)/g)?.map((x) => x.replace(/,$/, '').replace(/^"|"$/g, '')); if (c && c.length > 4) { const m = +c[2]!; (ENC.get(m) ?? ENC.set(m, []).get(m)!).push([+c[4]!, c[0]!]); } }
/** A mob's health: 1.12's, or the median of its rank and level (as on the site). */
const typical = new Map<string, number[]>(); for (const m of mobs.values()) if (m[15] > 0) (typical.get(m[4] + "|" + m[3]) ?? typical.set(m[4] + "|" + m[3], []).get(m[4] + "|" + m[3])!).push(m[15]); for (const l of typical.values()) l.sort((a, b) => a - b);
const mid = (k: string): number | undefined => { const l = typical.get(k); return l && l[l.length >> 1]; };
const hpOf = (id: number): number => { const m = mobs.get(id); if (!m) return 0; return m[15] > 0 ? m[15] : mid(m[4] + "|" + m[3]) ?? mid("0|" + m[3]) ?? 42 * Math.max(1, m[3]) + 40; };
// Where a script takes a boss before he's fought (CMaNGOS stratholme.h): Barthilas flees to the Slaughterhouse.
export const MOVED: Record<number, [number, number, number]> = { 10435: [4068.284, -3535.678, 122.771], 10439: [4032.643, -3378.546, 119.752] };
const WINGS: Record<string, number[][]> = J(S + "wings.json");
export const DPS = 1200, SPEED = 7, PACK = 12, LOOT = 1.5, DRINK = 1.25;
const SWAP = +(process.env.SWAP ?? 60); const PULL = 40, SHARED: Record<string, string> = { 'Stratholme Live': 'Stratholme Undead', 'Stratholme Undead': 'Stratholme Live', 'Lower Blackrock Spire': 'Upper Blackrock Spire', 'Upper Blackrock Spire': 'Lower Blackrock Spire' };
const regularOf = (n: string): number => { const r = D[n].bosses.map((id: number) => kills(id)).sort((a: number, b: number) => b - a).slice(0, 3); return r.reduce((s: number, x: number) => s + x / r.length, 0); };
/** Yards on foot from the way to every floor. */
export function spread(g: Inside, from: number[]): Float32Array { const d = new Float32Array(g.cell.length).fill(Infinity); let edge = [...new Set(from)]; for (const f of edge) d[f] = 0; for (let s = CELL; edge.length && s < 400; s += CELL) { const more: number[] = []; for (const i of edge) for (let k = 0; k < 4; k++) { const j = g.next[i * 8 + k]!; if (j >= 0 && d[j] === Infinity) { d[j] = s; more.push(j); } } edge = more; } return d; }
export interface Pack { ids: number[]; ws: number[]; n: number; pts: [number, number, number][]; mob: number[]; hp: number; secs: number; boss: number; floor: number }
export interface Plan { g: Inside; packs: Pack[]; path: number[]; dead: Set<number>; stops: { boss: number; at: number; k: number }[]; entrance: number; walked: number; hit: Map<number, number> }
export async function plan(name: string, map: number, ent: RegExp, log = true): Promise<Plan> {
  const d = D[name], inst = new Map<number, number>(d.mobs), bossSet = new Set<number>(d.bosses);
  const all = WINGS[name] ? WINGS[name]!.map(([id, x, y, z, w]) => ({ id: id!, w: w!, p: MOVED[id!] ?? ([x, y, z] as [number, number, number]) })) : [...inst.keys()].flatMap((id) => (C.inside[id] ?? []).filter((p: number[]) => p[0] === map).map((p: number[]) => ({ id, w: p[4]! as number, p: [p[1], p[2], p[3]] as [number, number, number] })));
  const en = cm.tele.rows.filter((r: string[]) => +r[6]! === map && ent.test(r[1]!))[0], door = [+en[7], +en[8], +en[9]];
  const lo = (k: number) => Math.min(door[k]!, ...all.map((a) => a.p[k]!)) - 60, hi = (k: number) => Math.max(door[k]!, ...all.map((a) => a.p[k]!)) + 60;
  const T0 = Date.now(), tick = (s: string) => console.error(`   ${name} ${s} ${((Date.now() - T0) / 1000).toFixed(1)}s`);
  const g = insideOf(await solids(map, [lo(0), lo(1), hi(0), hi(1)]), [lo(0), lo(1), lo(2) + 20, hi(0), hi(1), hi(2)]);
  const entrance = floorAt(g, door[0]!, door[1]!, door[2]!, 6);
  tick("floors " + g.cell.length);
  const reach = walkFrom(g, entrance).cost, ok = new Uint8Array(g.cell.length); reach.forEach((c, i) => { if (c < Infinity) ok[i] = 1; });
  const sp = all.map((a) => ({ ...a, f: floorAt(g, ...a.p, 4, ok) })).filter((a) => a.f >= 0);
  // packs: spawns within PACK yards walking (bosses stand with what's around them)
  const by = new Map<number, number[]>(); sp.forEach((a, i) => { const l = by.get(a.f); if (l) l.push(i); else by.set(a.f, [i]); });
  const parent = sp.map((_, i) => i), find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const near = (f: number, within: number): Map<number, number> => { const seen = new Map([[f, 0]]); let edge = [f]; const max = within / CELL; const q: [number, number][] = [[f, 0]]; for (let h = 0; h < q.length; h++) { const [i, s] = q[h]!; if (s >= max) continue; for (let k = 0; k < 8; k++) { const j = g.next[i * 8 + k]!; const t = s + (k < 4 ? 1 : 1.41); if (j >= 0 && t <= max && !(seen.get(j)! <= t)) { seen.set(j, t); q.push([j, t]); } } } void edge; return seen; };
  const PK = 9; sp.forEach((a, i) => { for (const j of near(a.f, PK).keys()) for (const k of by.get(j) ?? []) parent[find(i)] = find(k); });
  tick("linked " + sp.length);
  const groups = new Map<number, number[]>(); sp.forEach((_, i) => { const r = find(i); (groups.get(r) ?? groups.set(r, []).get(r)!).push(i); });
  const lv = d.lv[1] || 60;
  const packs: Pack[] = [...groups.values()].map((l) => { const ids = l.map((i) => sp[i]!.id), ws = l.map((i) => sp[i]!.w), n = ws.reduce((s, w) => s + w, 0), hp = ids.reduce((s, id, i) => s + ws[i]! * hpOf(id), 0); const boss = ids.find((id) => bossSet.has(id)) ?? 0; return { ids, ws, n, pts: l.map((i) => sp[i]!.p), mob: l, hp, secs: (hp / DPS) * DRINK + LOOT * n + 3, boss, floor: sp[l.find((i) => bossSet.has(sp[i]!.id)) ?? l[0]!]!.f }; });
  const regular = d.bosses.map((id: number) => kills(id)).sort((a: number, b: number) => b - a).slice(0, 3), top = regular.reduce((s: number, x: number) => s + x / regular.length, 0);
  const stands = new Map<number, number>(); sp.forEach((a) => stands.set(a.id, (stands.get(a.id) ?? 0) + a.w)); const sister = SHARED[name] ? regularOf(SHARED[name]!) : 0; // mobs that stand in two runs of one map share their kills
  const totalK = [...stands].filter(([id]) => !bossSet.has(id)).reduce((s, [id]) => s + kills(id), 0), totalN = [...stands].filter(([id]) => !bossSet.has(id)).reduce((s, [, n]) => s + n, 0), usual = Math.min(1, (5 * totalK) / totalN / (top + sister * 0.5));
  const both = (id: number): boolean => !!SHARED[name] && D[SHARED[name]!].mobs.some(([x]: number[]) => x === id);
  const rate = (id: number): number => Math.min(1, (5 * kills(id) + usual * 5 * stands.get(id)!) / (stands.get(id)! * (top + (both(id) ? sister : 0) + 5)));
  const share = packs.map((p) => { let a = 0, b = 0; for (const [i, id] of p.ids.entries()) { const w = p.ws[i]! * hpOf(id); if (bossSet.has(id)) continue; a += w * rate(id); b += w; } return b ? a / b : 1; });
  // who notices you where
  const zone: (number[] | undefined)[] = new Array(g.cell.length);
  packs.forEach((p, k) => { const mine = new Set<number>(); for (const i of p.mob) { const a = Math.max(5, Math.min(25, 18 + ((mobs.get(sp[i]!.id)?.[2] ?? lv) - lv))); for (const j of near(sp[i]!.f, a).keys()) mine.add(j); } for (const j of mine) (zone[j] ??= []).push(k); });
  const combo = new Int32Array(g.cell.length), sets: number[][] = [[]], known = new Map<string, number>([['', 0]]); zone.forEach((z, i) => { if (!z) return; const key = z.join(); let c = known.get(key); if (c === undefined) { c = sets.length; sets.push(z); known.set(key, c); } combo[i] = c; });
  tick("zones " + sets.length);
  const dead = new Set<number>();
  const walk = (from: number, targets: number[]): { cost: Float32Array; prev: Int32Array } => { // seconds: walking, and fighting what notices you
    const n = g.cell.length, cost = new Float32Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), memo = new Map<number, number>();
    const enter = (a: number, b: number): number => { if (a === b || !b) return 0; const k = a * sets.length + b; let v = memo.get(k); if (v === undefined) { const A = sets[a]!; v = 0; for (const p of sets[b]!) if (!dead.has(p) && !A.includes(p)) v += packs[p]!.secs * (1 - share[p]!) + 1; memo.set(k, v); } return v; };
    let ids = new Int32Array(1 << 17), keys = new Float32Array(1 << 17), size = 0;
    const push = (id: number, key: number) => { if (size === ids.length) { const a = new Int32Array(size * 2), b = new Float32Array(size * 2); a.set(ids); b.set(keys); ids = a; keys = b; } let i = size++; while (i > 0) { const p = (i - 1) >> 1; if (keys[p]! <= key) break; ids[i] = ids[p]!; keys[i] = keys[p]!; i = p; } ids[i] = id; keys[i] = key; };
    cost[from] = 0; push(from, 0); const left = new Set(targets);
    while (size) { const id = ids[0]!, key = keys[0]!; size--; if (size) { const last = ids[size]!, lk = keys[size]!; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= size) break; if (c + 1 < size && keys[c + 1]! < keys[c]!) c++; if (keys[c]! >= lk) break; ids[i] = ids[c]!; keys[i] = keys[c]!; i = c; } ids[i] = last; keys[i] = lk; }
      if (key > cost[id]!) continue; if (left.delete(id) && !left.size) break;
      for (let k = 0; k < 12; k++) { const j = k < 8 ? g.next[id * 8 + k]! : g.drop[id * 4 + k - 8]!; if (j < 0) continue; const run = k < 4 ? CELL : k < 8 ? CELL * Math.SQRT2 : 6; const t = Math.fround(key + (run * (g.room[j]! < 3 ? 1.6 - g.room[j]! * 0.2 : 1)) / SPEED + enter(combo[id]!, combo[j]!)); if (t < cost[j]!) { cost[j] = t; prev[j] = id; push(j, t); } } }
    return { cost, prev }; };
  // the bosses groups kill: at least half as often as the most killed; the last by the game's own order ends the run
  const own = packs.map((p, k) => ({ k, id: p.boss, n: kills(p.boss) })).filter((b) => b.id);
  const goal = own.filter((b) => b.n >= top * 0.5), nm = (id: number) => mobs.get(id)?.[1] as string, enc = (ENC.get(map) ?? []).map(([o, n]) => [o, n.toLowerCase()] as const), ord = (id: number) => enc.find(([, n]) => n === nm(id)?.toLowerCase())?.[0] ?? -1;
  const last = [...goal].sort((a, b) => ord(b.id) - ord(a.id))[0]!;
  // order: cheapest way through them all, ending there (every leg with all packs standing, then walked for real)
  type Stop = { k: number; id: number; f: number }; let list: Stop[] = goal.map((b) => ({ k: b.k, id: b.id, f: packs[b.k]!.floor }));
  const M = new Map<number, Float32Array>(); const legCost = (a: number, b: number): number => M.get(a)![b]!; const know = (fs: number[]) => { for (const f of fs) if (!M.has(f)) M.set(f, walk(f, fs.filter((x) => !M.has(x) || true)).cost); };
  let path: number[] = [], stops: { boss: number; at: number; k: number }[] = [], picked = new Set<number>(); const hit = new Map<number, number>(); const kill = (f: number) => { for (const p of zone[f] ?? []) { dead.add(p); if (!hit.has(p)) hit.set(p, path.length - 1); } };
  for (let round = 0; round < 3; round++) {
    dead.clear(); hit.clear(); M.clear(); know([entrance, ...list.map((x) => x.f)]);
    const endK = last.k; let seq: Stop[] = [list.find((x) => x.k === endK)!]; const rest = list.filter((x) => x.k !== endK);
    const total = (q: Stop[]) => { let t = 0, at = entrance; for (const x of q) { t += legCost(at, x.f); at = x.f; } const o = q.filter((x) => x.id).map((x) => ord(x.id)).filter((x) => x >= 0); for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length; j++) if (o[i]! > o[j]!) t += SWAP; return t; };
    while (rest.length) { let bi = 0, bj = 0, bt = Infinity; const now = total(seq); rest.forEach((x, i) => { for (let j = 0; j < seq.length; j++) { const t = total([...seq.slice(0, j), x, ...seq.slice(j)]) - now; if (t < bt) { bt = t; bi = i; bj = j; } } }); seq.splice(bj, 0, rest.splice(bi, 1)[0]!); }
    for (let better = true; better;) { better = false; const now = total(seq); outer: for (let len = 1; len <= 3; len++) for (let i = 0; i + len < seq.length; i++) for (const rev of [false, true]) { const part = seq.slice(i, i + len), other = [...seq.slice(0, i), ...seq.slice(i + len)]; if (rev) part.reverse(); for (let j = 0; j < other.length; j++) { const q = [...other.slice(0, j), ...part, ...other.slice(j)]; if (total(q) < now - 0.01) { seq = q; better = true; break outer; } } }
      if (!better) outer2: for (let i = 0; i < seq.length - 1; i++) for (let j = i + 1; j < seq.length - 1; j++) { const q = [...seq.slice(0, i), ...seq.slice(i, j + 1).reverse(), ...seq.slice(j + 1)]; if (total(q) < now - 0.01) { seq = q; better = true; break outer2; } } }
    path = [entrance]; stops = []; let at = entrance; kill(entrance);
    for (const x of seq) { const w = walk(at, [x.f]), leg: number[] = []; for (let q = x.f; q !== at && q >= 0; q = w.prev[q]!) leg.push(q); leg.reverse(); for (const f of leg) { path.push(f); kill(f); } dead.add(x.k); if (!hit.has(x.k)) hit.set(x.k, path.length - 1); stops.push({ boss: x.id, at: path.length - 1, k: x.k }); at = x.f; }
    // what groups kill besides: the packs nearest the way, until each kind's recorded number is reached
    const need = new Map([...stands].filter(([id]) => !bossSet.has(id)).map(([id, n]) => [id, rate(id) * n])); for (const k of dead) packs[k]!.ids.forEach((id, i) => { if (need.has(id)) need.set(id, need.get(id)! - packs[k]!.ws[i]!); });
    const off = spread(g, path); picked = new Set(); const far: Stop[] = [];
    for (const k of packs.map((_, k) => k).filter((k) => !dead.has(k) && !packs[k]!.boss && off[packs[k]!.floor]! < Infinity).sort((a, b) => off[packs[a]!.floor]! - off[packs[b]!.floor]!)) { const p = packs[k]!; const want = p.ids.reduce((s, id, i) => s + p.ws[i]! * Math.max(-1, Math.min(1, need.get(id) ?? 0)), 0); if (want < p.n * 0.5) continue; picked.add(k); p.ids.forEach((id, i) => { if (need.has(id)) need.set(id, need.get(id)! - p.ws[i]!); }); if (off[p.floor]! > PULL) far.push({ k, id: 0, f: p.floor }); }
    if (round === 2 || !far.length) break; list = [...list, ...far];
  }
  for (const k of picked) dead.add(k);
  for (const id of (d.bosses as number[]).filter((id) => !stands.has(id) && kills(id) >= top * 0.5).sort((a, b) => ord(a) - ord(b))) { const o = ord(id); let i = stops.findIndex((x) => x.boss && ord(x.boss) > o); if (i < 0) i = stops.length; const by = stops[i] ?? stops[stops.length - 1]!; stops.splice(i, 0, { boss: id, at: by.at, k: -1 }); }
  let walked = 0; for (let i = 1; i < path.length; i++) { const a = placeOf(g, path[i - 1]!), b = placeOf(g, path[i]!); walked += Math.hypot(a[0] - b[0], a[1] - b[1]); }
  if (log) {
    const isB = (id: number) => bossSet.has(id), cnt = (f: (p: Pack, k: number) => boolean) => packs.filter(f).reduce((s, p) => s + p.ids.reduce((t, id, i) => t + (isB(id) ? 0 : p.ws[i]!), 0), 0);
    const T = cnt(() => true), K = cnt((_, k) => dead.has(k)), rec = [...inst.keys()].filter((id) => !isB(id)).reduce((s, id) => s + kills(id), 0) * 5 / top;
    console.log(`== ${name}: ${packs.length} packs, ${dead.size} pulled; trash ${T.toFixed(0)}, on the route ${K.toFixed(0)} (${((K / T) * 100).toFixed(0)}%), recorded a run ~${rec.toFixed(0)} (${((rec / T) * 100).toFixed(0)}%); walk ${walked.toFixed(0)} yd = ${(walked / SPEED / 60).toFixed(1)} min; fight ${([...dead].reduce((s, k) => s + packs[k]!.secs, 0) / 60).toFixed(1)} of ${(packs.reduce((s, p) => s + p.secs, 0) / 60).toFixed(1)} min`);
    console.log('   route:', stops.map((s) => (s.boss ? `${nm(s.boss)} (${kills(s.boss)})` : '·')).join(' > ')); console.log('   skipped bosses:', own.filter((b) => !goal.includes(b)).map((b) => `${nm(b.id)} (${b.n})${dead.has(b.k) ? ' [in the way]' : ''}`).join(', ') || 'none');
    const stat = new Map<number, [number, number]>(); packs.forEach((p, k) => p.ids.forEach((id, i) => { if (isB(id)) return; const s = stat.get(id) ?? stat.set(id, [0, 0]).get(id)!; s[0] += p.ws[i]!; if (dead.has(k)) s[1] += p.ws[i]!; }));
    const rows = [...stat].filter(([, s]) => s[0] >= 4).map(([id, s]) => ({ id, n: s[0], p: s[1] / s[0], r: (5 * kills(id)) / s[0] / top })); const mp = rows.reduce((s, x) => s + x.p * x.n, 0) / rows.reduce((s, x) => s + x.n, 0), mr = rows.reduce((s, x) => s + x.r * x.n, 0) / rows.reduce((s, x) => s + x.n, 0);
    let a = 0, b = 0, c = 0; for (const x of rows) { a += x.n * (x.p - mp) * (x.r - mr); b += x.n * (x.p - mp) ** 2; c += x.n * (x.r - mr) ** 2; } console.log(`   per kind of mob, route vs recorded: correlation ${(a / Math.sqrt(b * c)).toFixed(2)} over ${rows.length} kinds;`, rows.sort((x, y) => y.n - x.n).slice(0, 12).map((x) => `${nm(x.id)} x${x.n.toFixed(0)} ${(x.p * 100).toFixed(0)}/${(x.r * 100).toFixed(0)}`).join(', '));
  }
  tick('done, floors ' + g.cell.length); return { g, packs, path, dead, stops, entrance, walked, hit };
}
if (process.argv[1]?.endsWith('route7.ts')) for (const a of process.argv.slice(2)) { const [name, map, ent] = a.split('|'); const t = Date.now(); try { await plan(name!, +map!, new RegExp(ent ?? '.', 'i')); console.log(`   ${((Date.now() - t) / 1000).toFixed(0)} s`); } catch (e) { console.log(name, 'FAILED', e); } }
