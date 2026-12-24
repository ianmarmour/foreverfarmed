// The route a group takes through a dungeon to clear it fast, over the dungeon's own floors (lib/inside.ts), laid out the
// way Mythic Dungeon Tools lays a run out.
//   Packs: spawns within PACK yards on foot of each other are pulled together.
//   The way: the quickest through every boss the group is after: walking, plus the whole fight with every pack that would
//     notice it (packs that can be walked around are left standing). The bosses come in the game's own order unless going
//     against it saves more than SWAP seconds, and the last one ends the run.
//   What opens a boss's door is killed before it (gates).
//   Optional bosses and quest stops are taken when they make the run at most SIDE seconds longer (a boss's own fight aside).
import { around, floorAt, insideOf, leapTo, markWalk, placeOf, quickest, reachable, spread, type Inside } from './inside.ts';

const SPEED = 7; // yards a second on foot
const PACK = 9;
const DPS = 1200, DRINK = 1.25, CORPSE = 1.5, START = 3; // a fight: health ÷ the group's damage, drinking with it, looting, getting to it
const SWAP = 60, SIDE = 60;
const BESIDE_WAY = 25; // yards: what a script brings this close to the way is fought
const EDGE = 60; // yards of map read around the spawns

type Point = [number, number, number];
export interface Spawn { id: number; at: Point; /** how many of it are there on average */ n: number }
export interface Run {
  door: Point;
  /** everything that stands there */
  spawns: Spawn[];
  /** what a script brings: it notices no one, and is fought where it comes */
  scripted: Spawn[];
  /** quest stops: each at any one of its spots */
  quests: { key: string; at: Point[] }[];
  /** what has to be dead before a boss can be fought: all of them, or a number of them (need) */
  gates: { before: number; spawns: Spawn[]; need: number }[];
  level: number;
  /** calm: it attacks no one */
  mob: (id: number) => { level: number; hp: number; calm: boolean };
  boss: (id: number) => boolean;
  /** bosses the group is after */
  goal: (id: number) => boolean;
  /** bosses there every run it takes along when they're close */
  option: (id: number) => boolean;
  /** a boss's place in the game's order (-1: not known) */
  order: (id: number) => number;
}
export interface Pack { mobs: Spawn[]; n: number; boss: number; floor: number; secs: number; scripted: boolean; /** where on the way it's pulled (an index into way; -1: left standing) */ at: number; /** yards off the way */ off: number }
export interface Route { g: Inside; way: number[]; yards: number; packs: Pack[]; quests: { key: string; at: number; spot: Point }[]; /** spawns no way leads to */ lost: Spawn[]; /** bosses it skips */ skipped: number[]; /** bosses and gates it can't get to */ missed: number[] }

export function boxOf(run: Run): [Point, Point] {
  const all = [run.door, ...run.spawns.map((s) => s.at), ...run.scripted.map((s) => s.at)];
  const least = (k: 0 | 1 | 2, f: 1 | -1): number => all.reduce((m, p) => Math.min(m, f * p[k]), Infinity) * f;
  return [[least(0, 1) - EDGE, least(1, 1) - EDGE, least(2, 1) - EDGE + 20], [least(0, -1) + EDGE, least(1, -1) + EDGE, least(2, -1) + EDGE]];
}

export function findRoute(run: Run, solids: Float32Array[]): Route {
  const g = insideOf(solids, boxOf(run).flat() as [number, number, number, number, number, number]);
  const door = floorAt(g, ...run.door, 6);
  if (door < 0) throw new Error('no floor at the entrance');
  let ok = reachable(g, door);
  const floorOf = (at: Point, among?: Uint8Array): number => {
    let floor = floorAt(g, ...at, 4, among);
    for (let down = 4; floor < 0 && down <= 40; down += 4) floor = floorAt(g, at[0], at[1], at[2] - down, 4, among); // a flier: what's below it
    return floor;
  };
  // A boss on a floor no walk leads to (Wailing Caverns' upper level) or out of (Immol'thar's pit): there's a jump.
  const gated = new Set(run.gates.flatMap((x) => x.spawns)), joined = new Uint8Array(g.cell.length);
  markWalk(g, door, joined);
  for (const s of [...run.spawns, ...run.scripted]) if (run.goal(s.id) || gated.has(s)) { const near = floorOf(s.at, ok), f = near < 0 ? floorOf(s.at) : near; if (f < 0 || joined[f]) continue; markWalk(g, f, joined); if (leapTo(g, door, f)) ok = reachable(g, door); }
  const lost: Spawn[] = [];
  const stands = (s: Spawn): { s: Spawn; floor: number }[] => { const floor = floorOf(s.at, ok); if (floor < 0) lost.push(s); return floor < 0 ? [] : [{ s, floor }]; };
  const spawns = run.spawns.flatMap(stands), scripted = run.scripted.flatMap(stands);

  // Packs.
  const on = new Map<number, number[]>();
  spawns.forEach((x, i) => { on.set(x.floor, [...(on.get(x.floor) ?? []), i]); });
  const parent = spawns.map((_, i) => i), find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  spawns.forEach((x, i) => { for (const f of around(g, x.floor, PACK)) for (const k of on.get(f) ?? []) parent[find(i)] = find(k); });
  const groups = new Map<number, typeof spawns>();
  spawns.forEach((x, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), x]); });
  const count = (list: Spawn[]): number => list.reduce((t, m) => t + m.n, 0);
  const fight = (list: Spawn[]): number => (list.length ? (list.reduce((t, m) => t + m.n * run.mob(m.id).hp, 0) / DPS) * DRINK + CORPSE * count(list) + START : 0);
  const bossOf = (list: Spawn[]): number => (list.find((m) => run.goal(m.id)) ?? list.find((m) => run.boss(m.id)))?.id ?? 0;
  const pack = (list: typeof spawns, isScripted: boolean): Pack => {
    const mobs = list.map((x) => x.s), boss = bossOf(mobs);
    return { mobs, n: count(mobs), boss, floor: (list.find((x) => x.s.id === boss) ?? list[0]!).floor, secs: fight(mobs), scripted: isScripted, at: -1, off: Infinity };
  };
  const packs = [...[...groups.values()].map((l) => pack(l, false)), ...scripted.map((x) => pack([x], true))];

  // Which packs notice someone where: at 18 yards for a mob of the group's level, a yard more or less for each level.
  const zones: (number[] | undefined)[] = new Array<number[] | undefined>(g.cell.length);
  const packAt = new Map<Spawn, number>();
  packs.forEach((p, k) => { for (const m of p.mobs) packAt.set(m, k); });
  const noticing = new Map<number, Set<number>>();
  for (const x of spawns) {
    if (run.mob(x.s.id).calm) continue;
    const k = packAt.get(x.s)!, mine = noticing.get(k) ?? noticing.set(k, new Set()).get(k)!;
    for (const f of around(g, x.floor, Math.max(5, Math.min(25, 18 + run.mob(x.s.id).level - run.level)))) mine.add(f);
  }
  for (const [k, mine] of noticing) for (const f of mine) (zones[f] ??= []).push(k);
  const sets: number[][] = [[]], known = new Map([['', 0]]), zone = new Int32Array(g.cell.length);
  zones.forEach((z, f) => { if (!z) return; const key = z.join(); let c = known.get(key); if (c === undefined) { c = sets.length; sets.push(z); known.set(key, c); } zone[f] = c; });

  const dead = new Set<number>();
  /** The quickest way with those dead: walking, and fighting what notices the group. */
  const go = (from: number, targets: number[]): ReturnType<typeof quickest> => {
    const memo = new Map<number, number>();
    return quickest(g, from, targets, SPEED, (i, j) => {
      const a = zone[i]!, b = zone[j]!;
      if (a === b || !b) return 0;
      const key = a * sets.length + b;
      let v = memo.get(key);
      if (v === undefined) { v = 0; for (const p of sets[b]!) if (!dead.has(p) && !sets[a]!.includes(p)) v += packs[p]!.secs; memo.set(key, v); }
      return v;
    });
  };

  // What to visit: a boss (at any one of the spots it may be at), what opens its door, or a quest stop.
  interface Stop { boss: number; quest: string; /** a gate of this boss, and of which gate */ before: number; gate: number; order: number; spots: { floor: number; pack: number; at: Point }[] }
  const spotsOf = (id: number): Stop['spots'] => packs.flatMap((p, k) => { const m = p.mobs.find((m) => m.id === id); return m ? [{ floor: [...spawns, ...scripted].find((x) => x.s === m)!.floor, pack: k, at: m.at }] : []; });
  const bosses = [...new Set(packs.flatMap((p) => p.mobs.map((m) => m.id)))].filter((id) => run.boss(id));
  const stopOf = (id: number): Stop => ({ boss: id, quest: '', before: 0, gate: -1, order: run.goal(id) ? run.order(id) : -1, spots: spotsOf(id) });
  const goals = bosses.filter(run.goal).map(stopOf);
  if (!goals.length) throw new Error('no boss to go for');
  const floorAtSpawn = new Map(spawns.map((x) => [x.s, x.floor]));
  const gates = run.gates.flatMap((x, gate): Stop[] => {
    if (!goals.some((s) => s.boss === x.before)) return [];
    const spots = [...new Map(x.spawns.filter((m) => packAt.has(m)).map((m) => [packAt.get(m)!, { floor: floorAtSpawn.get(m)!, pack: packAt.get(m)!, at: m.at }])).values()];
    const stop = (spots: Stop['spots']): Stop => ({ boss: 0, quest: '', before: x.before, gate, order: -1, spots });
    return x.need < spots.length ? Array.from({ length: x.need }, () => stop(spots)) : spots.map((s) => stop([s]));
  });
  const options: Stop[] = [...bosses.filter((id) => run.option(id)).map(stopOf),
    ...run.quests.map((q) => ({ boss: 0, quest: q.key, before: 0, gate: -1, order: -1, spots: q.at.flatMap((at) => { const floor = floorAt(g, ...at, 5, ok); return floor < 0 ? [] : [{ floor, pack: -1, at }]; }) }))].filter((o) => o.spots.length);
  // Every leg between them, with all packs standing: its walk, and the packs it meets.
  const floors = [...new Set([door, ...[...goals, ...gates, ...options].flatMap((s) => s.spots.map((x) => x.floor))])];
  const legs = new Map<number, Map<number, { walk: number; meets: number[] }>>();
  for (const f of floors) {
    const { prev, secs } = go(f, floors), to = new Map<number, { walk: number; meets: number[] }>();
    for (const t of floors) {
      if (secs[t] === Infinity) continue;
      const meets = new Set(sets[zone[t]!]!);
      let yards = 0, at = placeOf(g, t), z = zone[t]!;
      for (let c = t; c !== f; c = prev[c]!) {
        const b = placeOf(g, prev[c]!);
        yards += Math.hypot(at[0] - b[0], at[1] - b[1]); at = b;
        if (zone[prev[c]!] !== z) { z = zone[prev[c]!]!; for (const p of sets[z]!) meets.add(p); }
      }
      to.set(t, { walk: yards / SPEED, meets: [...meets] });
    }
    legs.set(f, to);
  }
  type Visit = [Stop, number]; // and which of its spots
  const mark = new Int32Array(packs.length);
  let turn = 0;
  const cost = (list: Visit[]): number => {
    let t = 0, at = door;
    turn++;
    for (let i = 0; i < list.length; i++) {
      const [s, k] = list[i]!;
      if (s.before) for (let j = 0; j < list.length; j++) if (j < i ? list[j]![0].boss === s.before : j > i && list[j]![0].gate === s.gate && list[j]![0].spots[list[j]![1]]!.pack === s.spots[k]!.pack) return Infinity;
    }
    for (const [s, k] of list) {
      const to = s.spots[k]!.floor, leg = legs.get(at)!.get(to);
      if (!leg) return Infinity;
      t += leg.walk;
      for (const p of leg.meets) if (mark[p] !== turn) { mark[p] = turn; t += packs[p]!.secs; }
      at = to;
    }
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (list[i]![0].order > list[j]![0].order && list[j]![0].order >= 0) t += SWAP;
    return t;
  };
  /** The cheapest place for a stop: [cost with it, which spot, where in the list]; the last boss stays last. */
  const cheapest = (list: Visit[], s: Stop): [number, number, number] => {
    let best: [number, number, number] = [Infinity, 0, 0];
    s.spots.forEach((_, k) => { for (let j = 0; j < list.length; j++) { const t = cost([...list.slice(0, j), [s, k], ...list.slice(j)]); if (t < best[0]) best = [t, k, j]; } });
    return best;
  };
  const improve = (list: Visit[]): Visit[] => {
    for (;;) {
      const now = cost(list) - 0.01, n = list.length - 1;
      const better = ((): Visit[] | null => {
        for (let i = 0; i <= n; i++) for (let k = 0; k < list[i]![0].spots.length; k++) { const q = list.map((v, j): Visit => (j === i ? [v[0], k] : v)); if (cost(q) < now) return q; }
        for (let len = 1; len <= n; len++)
          for (let i = 0; i + len <= n; i++) {
            const part = list.slice(i, i + len), other = [...list.slice(0, i), ...list.slice(i + len)], back = [...part].reverse();
            if (len > 1) { const q = [...other.slice(0, i), ...back, ...other.slice(i)]; if (cost(q) < now) return q; }
            if (len <= 3) for (let j = 0; j < other.length; j++) for (const p of len > 1 ? [part, back] : [part]) { const q = [...other.slice(0, j), ...p, ...other.slice(j)]; if (cost(q) < now) return q; }
          }
        return null;
      })();
      if (!better) return list;
      list = better;
    }
  };
  let list: Visit[] = [[goals.reduce((a, b) => (b.order > a.order ? b : a)), 0]];
  const missed: number[] = [];
  for (const rest = [...goals, ...gates].filter((s) => s !== list[0]![0]); rest.length;) {
    const found = rest.map((s) => cheapest(list, s)), i = found.reduce((a, f, k) => (f[0] < found[a]![0] ? k : a), 0), [t, k, j] = found[i]!, s = rest.splice(i, 1)[0]!;
    if (t < Infinity) list.splice(j, 0, [s, k]); else missed.push(s.boss || s.before);
  }
  list = improve(list);
  // Optional bosses and quest stops, the one that adds least first.
  const skipped: number[] = [];
  for (const rest = [...options]; rest.length;) {
    const now = cost(list), met = new Set(list.flatMap(([s, k], i) => legs.get(i ? list[i - 1]![0].spots[list[i - 1]![1]]!.floor : door)!.get(s.spots[k]!.floor)!.meets));
    const found = rest.map((s) => { const c = cheapest(list, s), p = s.spots[c[1]]!.pack; return { c, extra: c[0] - now - (p >= 0 && !met.has(p) && !packs[p]!.scripted ? packs[p]!.secs : 0) }; });
    const i = found.reduce((a, f, k) => (f.extra < found[a]!.extra ? k : a), 0);
    if (!(found[i]!.extra <= SIDE)) { skipped.push(...rest.map((s) => s.boss).filter(Boolean)); break; }
    list.splice(found[i]!.c[2], 0, [rest.splice(i, 1)[0]!, found[i]!.c[1]]);
  }
  list = improve(list);

  // A boss that may be at any of several spots is met where the route looks for it.
  for (const [s, k] of list) if (s.boss && s.spots.length > 1) {
    const n = s.spots.reduce((t, x) => t + packs[x.pack]!.mobs.filter((m) => m.id === s.boss).reduce((u, m) => u + m.n, 0), 0);
    s.spots.forEach((x, i) => {
      const p = packs[x.pack]!, one = p.mobs.find((m) => m.id === s.boss)!;
      p.mobs = [...p.mobs.filter((m) => m.id !== s.boss), ...(i === k ? [{ ...one, n }] : [])];
      p.boss = i === k ? s.boss : bossOf(p.mobs); p.n = count(p.mobs); p.secs = fight(p.mobs);
    });
  }
  // Of a gate's mobs that may stand at any of several spots, one is met at each spot the route picks.
  run.gates.forEach((x, gate) => {
    const picked = new Set(list.filter(([s]) => s.gate === gate && s.spots.length > 1).map(([s, k]) => s.spots[k]!.pack));
    if (!picked.size) return;
    const all = x.spawns.filter((m) => packAt.has(m)), kinds = new Set(all.map((m) => m.id)), rest = Math.max(0, count(all) - picked.size) / Math.max(1, all.length - picked.size), seen = new Set<number>();
    for (const m of all) {
      const k = packAt.get(m)!, p = packs[k]!, first = picked.has(k) && !seen.has(k);
      seen.add(k);
      p.mobs = p.mobs.map((o) => (kinds.has(o.id) && o.at === m.at ? { ...o, n: first ? 1 : rest } : o)); p.n = count(p.mobs); p.secs = fight(p.mobs);
    }
  });
  // Walk it, with what's dead dead.
  const way = [door], quests: Route['quests'] = [];
  const kill = (k: number): void => { dead.add(k); if (packs[k]!.at < 0) packs[k]!.at = way.length - 1; };
  const enter = (f: number): void => { for (const k of sets[zone[f]!]!) kill(k); };
  enter(door);
  for (const [s, k] of list) {
    const from = way[way.length - 1]!, x = s.spots[k]!, { prev } = go(from, [x.floor]), leg: number[] = [];
    for (let f = x.floor; f !== from && f >= 0; f = prev[f]!) leg.push(f);
    for (const f of leg.reverse()) { way.push(f); enter(f); }
    if (x.pack >= 0) kill(x.pack);
    if (s.quest) quests.push({ key: s.quest, at: way.length - 1, spot: x.at });
  }
  const places = way.map((f) => placeOf(g, f)), off = spread(g, way);
  for (const p of packs) {
    p.off = off[p.floor]!;
    if (p.at >= 0 || !p.scripted || p.off > BESIDE_WAY) continue;
    const a = placeOf(g, p.floor), far = (b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] - b[2]) * 3);
    p.at = places.reduce((best, b, i) => (far(b) < far(places[best]!) ? i : best), 0);
  }
  const yards = places.reduce((t, p, i) => t + (i ? Math.hypot(p[0] - places[i - 1]![0], p[1] - places[i - 1]![1]) : 0), 0);
  return { g, way, yards, packs: packs.filter((p) => p.mobs.length), quests, lost, skipped, missed };
}

export interface Pull { at: number; boss: number; packs: Pack[] }
const MOST = 8, SOON = 16, CLOSE = 24;
/** The packs pulled, put together the way a group does: packs reached within SOON yards of walking and CLOSE to each other
 *  are one pull, up to MOST mobs and one boss. In order. */
export function pullsOf(r: Route): Pull[] {
  const places = r.way.map((f) => placeOf(r.g, f)), walked = [0];
  for (let i = 1; i < places.length; i++) walked.push(walked[i - 1]! + Math.hypot(places[i]![0] - places[i - 1]![0], places[i]![1] - places[i - 1]![1]));
  const gap = (a: Pack, b: Pack): number => Math.min(...a.mobs.flatMap((p) => b.mobs.map((q) => Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1], (p.at[2] - q.at[2]) * 2))));
  const pulls: Pull[] = [];
  for (const p of r.packs.filter((p) => p.at >= 0).sort((a, b) => a.at - b.at || Number(!!a.boss) - Number(!!b.boss))) {
    const l = pulls[pulls.length - 1], size = l?.packs.reduce((s, q) => s + q.n, 0) ?? 0;
    // A rare that's seldom there doesn't make it a boss's pull.
    const boss = p.mobs.some((m) => m.id === p.boss && m.n >= 0.5) ? p.boss : 0;
    if (l && !p.scripted && walked[p.at]! - walked[l.at]! <= SOON && l.packs.some((q) => !q.scripted && gap(p, q) <= CLOSE) && size + p.n <= MOST && !(boss && l.boss)) { l.packs.push(p); l.boss ||= boss; } else pulls.push({ at: p.at, boss, packs: [p] });
  }
  return pulls;
}

/** The floors within `reach` yards of the way and the packs, as squares a yard wide: [east, south, height] yards from a corner. */
export function floorsNear(r: Route, reach: number, [maxX, maxY]: [number, number]): [number, number, number][] {
  const near = spread(r.g, [...r.way, ...r.packs.map((p) => p.floor)], reach), squares = new Map<string, [number, number, number, number]>();
  for (let f = 0; f < near.length; f++) {
    if (near[f] === Infinity) continue;
    const [x, y, z] = placeOf(r.g, f), east = Math.floor(maxY - y), south = Math.floor(maxX - x);
    for (let level = 0; ; level++) { // floors above each other: a level each
      const key = `${east},${south},${level}`, q = squares.get(key);
      if (!q) { squares.set(key, [east, south, z, 1]); break; }
      if (Math.abs(q[2] / q[3] - z) < 2.5) { q[2] += z; q[3]++; break; }
    }
  }
  return [...squares.values()].filter((q) => q[3] >= 2).map(([e, s, z, n]) => [e, s, z / n]);
}
