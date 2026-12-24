// The route a group takes through a dungeon to clear it fast, over the dungeon's own floors (lib/inside.ts), laid out the
// way Mythic Dungeon Tools lays a run out.
//   Packs: spawns within PACK yards on foot of each other are pulled together.
//   The way: the quickest through every boss the group is after: walking, plus the whole fight with every pack that would
//     notice it: any that sees one of the five, from its spot or from anywhere on its patrol (packs that can be walked
//     around are left standing). The bosses come in the game's own order unless going
//     against it saves more than SWAP seconds, and the last one ends the run. Ground walked a second time counts double.
//   Between two stops it keeps to the middle of the passage: each leg is laid again near the quickest one, past the same
//     packs, with walls costing extra up to MIDDLE yards away, and then drawn straight where that's no nearer to a wall.
//   Where it does come back the way it went, both ways are drawn as one line (bundle).
//   What stands beside the way in the same room (BESIDE yards) is pulled too when players' loot shows groups killing it, and
//     what's right next to it (NEXT yards) always when none of it is elite: nobody hugs a wall to get around a few lashers.
//   What opens a boss's door is killed before it (gates).
//   Optional bosses and quest stops are taken when they make the run at most SIDE seconds longer (a boss's own fight aside).
import { CELL, around, floorAt, inSight, insideOf, leapTo, markWalk, placeOf, quickest, reachable, shut, spread, type Inside } from './inside.ts';

const SPEED = 7; // yards a second on foot
const PACK = 9;
const DPS = 1200, DRINK = 1.25, CORPSE = 1.5, START = 3; // a fight: health ÷ the group's damage, drinking with it, looting, getting to it
const SWAP = 15, SIDE = 30;
const PARTY = 4; // yards: five players keep to a line no better than that, and a mob that sees any one of them comes
const HEARS = 8; // yards: near enough to come round a corner
const AGAIN = 1; // how much longer ground that's been walked before counts: a way that doubles back is taken only when it's much shorter
const PATCH = 16; // columns: what counts as the same ground
const BESIDE = 30, NEXT = 20; // yards on foot
const BESIDE_WAY = 25; // yards: what a script brings this close to the way is fought
const MIDDLE = 10, HUG = 4; // yards: how far from a wall the way likes to be, and how much further (times) hugging one counts as
const ASIDE = 16; // yards: how far a leg may be from the quickest one to get there
const EDGE = 60; // yards of map read around the spawns

type Point = [number, number, number];
export interface Spawn { id: number; at: Point; /** how many of it are there on average */ n: number; /** how it moves about (lib/classic.ts) */ roams?: number | number[] }
export interface Run {
  door: Point;
  /** doors that stay closed */
  shut?: [number, number, number, number?][];
  /** long jumps: from, to */
  jumps?: [Point, Point][];
  /** everything that stands there */
  spawns: Spawn[];
  /** what a script brings: it notices no one, and is fought where it comes */
  scripted: Spawn[];
  /** quest stops: each at any one of its spots */
  quests: { key: string; at: Point[] }[];
  /** what has to be dead before a boss can be fought: all of them, or a number of them (need) */
  gates: { before: number; spawns: Spawn[]; need: number }[];
  /** how many of a mob players' loot shows a run killing */
  want: (id: number) => number;
  /** the boss that has to be dead before this one shows up or fights (0: none) */
  after: (id: number) => number;
  level: number;
  /** calm: it attacks no one; weak: not an elite */
  mob: (id: number) => { level: number; hp: number; calm: boolean; weak: boolean };
  boss: (id: number) => boolean;
  /** bosses the group is after */
  goal: (id: number) => boolean;
  /** bosses there every run it takes along when they're close */
  option: (id: number) => boolean;
  /** a boss's place in the game's order (-1: not known) */
  order: (id: number) => number;
}
export interface Pack { mobs: Spawn[]; n: number; boss: number; floor: number; secs: number; scripted: boolean; /** where on the way it's pulled (an index into way; -1: left standing) */ at: number; /** yards off the way */ off: number }
export interface Route { g: Inside; way: number[]; /** where the way runs: a place for each of its floors, without the grid's corners */ line: Point[]; yards: number; packs: Pack[]; quests: { key: string; at: number; spot: Point }[]; /** spawns no way leads to */ lost: Spawn[]; /** bosses it skips */ skipped: number[]; /** bosses and gates it can't get to */ missed: number[] }

export function boxOf(run: Run): [Point, Point] {
  const all = [run.door, ...run.spawns.map((s) => s.at), ...run.scripted.map((s) => s.at)];
  const least = (k: 0 | 1 | 2, f: 1 | -1): number => all.reduce((m, p) => Math.min(m, f * p[k]), Infinity) * f;
  return [[least(0, 1) - EDGE, least(1, 1) - EDGE, least(2, 1) - EDGE + 20], [least(0, -1) + EDGE, least(1, -1) + EDGE, least(2, -1) + EDGE]];
}

export function findRoute(run: Run, solids: Float32Array[]): Route {
  const g = insideOf(solids, boxOf(run).flat() as [number, number, number, number, number, number]);
  for (const [x, y, z, yards] of run.shut ?? []) shut(g, [x, y, z], yards);
  for (const [from, to] of run.jumps ?? []) { const a = floorAt(g, ...from, 6), b = floorAt(g, ...to, 6); if (a >= 0 && b >= 0) g.drop[a * 4 + Math.max(0, [0, 1, 2, 3].findIndex((d) => g.drop[a * 4 + d]! < 0))] = b; }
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
  const path = (s: Spawn): number[] => (Array.isArray(s.roams) ? s.roams : []), walks = spawns.map((x) => path(x.s).join());
  spawns.forEach((x, i) => { for (const f of around(g, x.floor, PACK)) for (const k of on.get(f) ?? []) if (walks[k] === walks[i]) parent[find(i)] = find(k); });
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

  // Which packs notice someone where: in sight, at 18 yards for a mob of the group's level, a yard more or less for each level.
  const zones: (number[] | undefined)[] = new Array<number[] | undefined>(g.cell.length);
  const packAt = new Map<Spawn, number>();
  packs.forEach((p, k) => { for (const m of p.mobs) packAt.set(m, k); });
  const noticing = new Map<number, Set<number>>(), views = new Map<string, number[]>();
  /** The floors along a patrol's path, one every few yards: whoever comes near any of it meets the patrol sooner or later. */
  const posts = (p: number[]): number[] => {
    const out: number[] = [];
    for (let i = 3; i < p.length; i += 3) { const n = Math.max(1, Math.round(Math.hypot(p[i]! - p[i - 3]!, p[i + 1]! - p[i - 2]!) / 5)); for (let k = 0; k < n; k++) { const at = [0, 1, 2].map((d) => p[i - 3 + d]! + ((p[i + d]! - p[i - 3 + d]!) * k) / n) as Point, f = floorAt(g, ...at, 4, ok); if (f >= 0) out.push(f); } }
    return [...new Set(out)];
  };
  for (const x of spawns) {
    if (run.mob(x.s.id).calm) continue;
    const k = packAt.get(x.s)!, mine = noticing.get(k) ?? noticing.set(k, new Set()).get(k)!;
    const far = Math.max(5, Math.min(25, 18 + run.mob(x.s.id).level - run.level)) + PARTY + (typeof x.s.roams === 'number' ? Math.min(5, x.s.roams) / 2 : 0);
    for (const post of [x.floor, ...posts(path(x.s))]) {
      const key = `${post},${far}`;
      let seen = views.get(key);
      if (!seen) views.set(key, seen = [...inSight(g, post, far), ...around(g, post, HEARS)]);
      for (const f of seen) mine.add(f);
    }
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
  const wanted = (id: number): boolean => run.goal(id) || bosses.some((b) => run.goal(b) && run.after(b) === id); // and who has to die first
  const goals = bosses.filter(wanted).map(stopOf);
  if (!goals.length) throw new Error('no boss to go for');
  const floorAtSpawn = new Map(spawns.map((x) => [x.s, x.floor]));
  const gates = run.gates.flatMap((x, gate): Stop[] => {
    if (!goals.some((s) => s.boss === x.before)) return [];
    const spots = [...new Map(x.spawns.filter((m) => packAt.has(m)).map((m) => [packAt.get(m)!, { floor: floorAtSpawn.get(m)!, pack: packAt.get(m)!, at: m.at }])).values()];
    const stop = (spots: Stop['spots']): Stop => ({ boss: 0, quest: '', before: x.before, gate, order: -1, spots });
    return x.need < spots.length ? Array.from({ length: x.need }, () => stop(spots)) : spots.map((s) => stop([s]));
  });
  const options: Stop[] = [...bosses.filter((id) => run.option(id) && !wanted(id)).map(stopOf),
    ...run.quests.map((q) => ({ boss: 0, quest: q.key, before: 0, gate: -1, order: -1, spots: q.at.flatMap((at) => { const floor = floorAt(g, ...at, 5, ok); return floor < 0 ? [] : [{ floor, pack: -1, at }]; }) }))].filter((o) => o.spots.length);
  // Every leg between them, with all packs standing: its walk, and the packs it meets.
  const floors = [...new Set([door, ...[...goals, ...gates, ...options].flatMap((s) => s.spots.map((x) => x.floor))])];
  interface Leg { walk: number; meets: number[]; /** the patches of ground it crosses, and its yards on each */ ground: number[]; yards: number[] }
  const legs = new Map<number, Map<number, Leg>>(), patches = new Map<string, number>();
  const patchOf = (i: number): number => { const r = (g.cell[i]! / g.cols) | 0, key = `${(r / PATCH) | 0},${((g.cell[i]! - r * g.cols) / PATCH) | 0},${Math.round(g.z[i]! / 6)}`; let n = patches.get(key); if (n === undefined) patches.set(key, n = patches.size); return n; };
  for (const f of floors) {
    const { prev, secs } = go(f, floors), to = new Map<number, Leg>();
    for (const t of floors) {
      if (secs[t] === Infinity) continue;
      const meets = new Set(sets[zone[t]!]!);
      const on = new Map<number, number>();
      let yards = 0, at = placeOf(g, t), z = zone[t]!;
      for (let c = t; c !== f; c = prev[c]!) {
        const b = placeOf(g, prev[c]!);
        const step = Math.hypot(at[0] - b[0], at[1] - b[1]), patch = patchOf(c);
        yards += step; at = b; on.set(patch, (on.get(patch) ?? 0) + step);
        if (zone[prev[c]!] !== z) { z = zone[prev[c]!]!; for (const p of sets[z]!) meets.add(p); }
      }
      to.set(t, { walk: yards / SPEED, meets: [...meets], ground: [...on.keys()], yards: [...on.values()] });
    }
    legs.set(f, to);
  }
  type Visit = [Stop, number]; // and which of its spots
  const mark = new Int32Array(packs.length), trod = new Int32Array(patches.size);
  let turn = 0;
  const cost = (list: Visit[]): number => {
    let t = 0, at = door;
    turn++;
    for (let i = 0; i < list.length; i++) {
      const [s, k] = list[i]!;
      if (s.before) for (let j = 0; j < list.length; j++) if (j < i ? list[j]![0].boss === s.before : j > i && list[j]![0].gate === s.gate && list[j]![0].spots[list[j]![1]]!.pack === s.spots[k]!.pack) return Infinity;
    }
    for (let i = 0; i < list.length; i++) { const first = list[i]![0].boss && run.after(list[i]![0].boss); if (first) for (let j = i + 1; j < list.length; j++) if (list[j]![0].boss === first) return Infinity; }
    for (const [s, k] of list) {
      const to = s.spots[k]!.floor, leg = legs.get(at)!.get(to);
      if (!leg) return Infinity;
      t += leg.walk;
      for (let i = 0; i < leg.ground.length; i++) if (trod[leg.ground[i]!] === turn) t += (leg.yards[i]! / SPEED) * AGAIN;
      for (const c of leg.ground) trod[c] = turn;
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
  const way = [door], line = [placeOf(g, door)], stops = new Set([0]), quests: Route['quests'] = [], walls = offWalls(g), quick = 1 / SPEED;
  // Ground the way has been on is the easiest to walk: it comes back on the line it went on.
  const been = new Uint8Array(g.cell.length);
  const hugging = (f: number): number => (been[f] ? -0.55 : HUG * (1 - walls[f]! / MIDDLE) ** 2);
  const kill = (k: number): void => { dead.add(k); if (packs[k]!.at < 0) packs[k]!.at = way.length - 1; };
  const enter = (f: number): void => { for (const k of sets[zone[f]!]!) kill(k); };
  enter(door);
  for (const [s, k] of list) {
    const from = way[way.length - 1]!, x = s.spots[k]!, { prev } = go(from, [x.floor]), fast = back(prev, from, x.floor);
    // The same leg down the middle: near the quickest one, and past no pack that one leaves standing.
    const near = spread(g, fast, ASIDE), met = new Set(fast.flatMap((f) => sets[zone[f]!]!));
    const extra = (i: number, j: number): number => {
      let v = near[j] === Infinity ? 1 : 0;
      if (zone[j] && zone[j] !== zone[i]) for (const p of sets[zone[j]!]!) if (!dead.has(p) && !met.has(p) && !sets[zone[i]!]!.includes(p)) v += 60 + packs[p]!.secs;
      return v;
    };
    const mid = back(quickest(g, from, [x.floor], SPEED, (i, j) => hugging(j) * CELL * quick + extra(i, j)).prev, from, x.floor);
    const leg = straighten(g, mid, hugging, (i, j) => extra(i, j) * SPEED);
    line.push(...smooth(g, leg, walls).slice(1));
    for (const f of leg.slice(1)) { way.push(f); enter(f); }
    for (const f of leg) for (const j of around(g, f, 1.5)) been[j] = 1;
    if (x.pack >= 0) kill(x.pack);
    stops.add(way.length - 1);
    if (s.quest) quests.push({ key: s.quest, at: way.length - 1, spot: x.at });
  }
  const places = bundle(g, way, line, stops), off = spread(g, way);
  const nearest = (p: Pack): number => {
    const a = placeOf(g, p.floor), far = (b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] - b[2]) * 3);
    return places.reduce((best, b, i) => (far(b) < far(places[best]!) ? i : best), 0);
  };
  for (const p of packs) {
    p.off = off[p.floor]!;
    if (p.at >= 0 || !p.scripted || p.off > BESIDE_WAY) continue;
    p.at = nearest(p);
  }
  // Beside the way, the nearest first: all that's weak, and up to as many of a kind as players kill.
  const killed = new Map<number, number>(), add = (p: Pack): void => { for (const m of p.mobs) killed.set(m.id, (killed.get(m.id) ?? 0) + m.n); };
  for (const p of packs) if (p.at >= 0) add(p);
  for (const p of packs.filter((p) => p.at < 0 && !p.scripted && !p.boss && p.off <= BESIDE).sort((a, b) => a.off - b.off)) {
    const weak = p.off <= NEXT && p.mobs.every((m) => { const f = run.mob(m.id); return f.weak && !f.calm; });
    if (!weak && count(p.mobs.filter((m) => (killed.get(m.id) ?? 0) + m.n <= run.want(m.id) + 0.5)) * 2 < p.n) continue;
    p.at = nearest(p); add(p);
  }
  // A patrol is met on its path, where that comes nearest the way.
  for (const p of packs) {
    const w = p.at >= 0 && p.mobs[0] ? path(p.mobs[0]) : [];
    if (!w.length) continue;
    const here = places[p.at]!, first = p.mobs[0]!.at, on: Point[] = posts(w).map((f) => placeOf(g, f));
    if (!on.length) continue;
    const to = on.reduce((a, b) => (Math.hypot(b[0] - here[0], b[1] - here[1], (b[2] - here[2]) * 3) < Math.hypot(a[0] - here[0], a[1] - here[1], (a[2] - here[2]) * 3) ? b : a));
    p.mobs = p.mobs.map((m) => ({ ...m, at: [0, 1, 2].map((d) => m.at[d as 0] - first[d as 0] + to[d as 0]) as Point }));
  }
  const yards = places.reduce((t, p, i) => t + (i ? Math.hypot(p[0] - places[i - 1]![0], p[1] - places[i - 1]![1]) : 0), 0);
  return { g, way, line: places, yards, packs: packs.filter((p) => p.mobs.length), quests, lost, skipped, missed };
}

/** From the floors before each floor: the way from one to another, both ends included. */
function back(prev: Int32Array, from: number, to: number): number[] {
  const leg: number[] = [];
  for (let f = to; f !== from && f >= 0; f = prev[f]!) leg.push(f);
  return [...leg, from].reverse();
}
/** Yards from every floor to the nearest wall or edge, up to MIDDLE. */
function offWalls(g: Inside): Float32Array {
  const n = g.cell.length, off = new Float32Array(n).fill(MIDDLE), wall = new Int32Array(n).fill(-1);
  const far = (a: number, b: number): number => { const r = (g.cell[a]! / g.cols) | 0, q = (g.cell[b]! / g.cols) | 0; return Math.hypot(r - q, g.cell[a]! - r * g.cols - (g.cell[b]! - q * g.cols)) * CELL; };
  let edge: number[] = [];
  for (let i = 0; i < n; i++) if (g.room[i] === 0) { off[i] = 0; wall[i] = i; edge.push(i); }
  while (edge.length) { // each floor hands on the wall it's nearest to
    const more: number[] = [];
    for (const i of edge) for (let d = 0; d < 8; d++) { const j = g.next[i * 8 + d]!; if (j < 0) continue; const v = far(j, wall[i]!); if (v < off[j]! - 1e-3) { off[j] = v; wall[j] = wall[i]!; more.push(j); } }
    edge = more;
  }
  return off;
}
/** A leg with straight stretches wherever walking straight costs no more: `toll` is how much longer than it is a yard on a
 *  floor counts, `extra` what stepping from one floor to the next adds (yards). */
function straighten(g: Inside, leg: number[], toll: (f: number) => number, extra: (i: number, j: number) => number): number[] {
  const at = (f: number): [number, number] => { const r = (g.cell[f]! / g.cols) | 0; return [r, g.cell[f]! - r * g.cols]; };
  /** the floors straight from one to another, and what they cost (null: something's between them) */
  const direct = (from: number, to: number): [number[], number] | null => {
    const list = straight(g, from, to);
    if (!list) return null;
    const [r0, k0] = at(from), [r1, k1] = at(to), yard = (Math.hypot(r1 - r0, k1 - k0) * CELL) / list.length;
    return [list, list.reduce((t, j, i) => t + yard * (1 + toll(j)) + extra(i ? list[i - 1]! : from, j), 0)];
  };
  const cost = [0];
  for (let i = 1; i < leg.length; i++) { const [a, b] = at(leg[i - 1]!), [c, d] = at(leg[i]!); cost.push(cost[i - 1]! + Math.hypot(a - c, b - d) * CELL * (1 + toll(leg[i]!)) + extra(leg[i - 1]!, leg[i]!)); }
  const out = [leg[0]!];
  for (let i = 0; i < leg.length - 1;) {
    let to = i + 1, by = [leg[to]!];
    for (let j = Math.min(leg.length - 1, i + 160); j > i + 2; j -= 3) { const s = direct(leg[i]!, leg[j]!); if (s && s[1] <= (cost[j]! - cost[i]!) * 1.01) { to = j; by = s[0]; break; } }
    out.push(...by); i = to;
  }
  return out;
}
/** A leg's places without the grid's corners: each the middle of those up to 8 yards before and after it, or fewer where
 *  that would cut through a wall (and next to such a spot: how many changes little by little, or it would kink). */
function smooth(g: Inside, leg: number[], walls: Float32Array): Point[] {
  const n = leg.length;
  let line = leg.map((f) => placeOf(g, f));
  const middle = (i: number, r: number): Point => {
    let x = 0, y = 0, z = 0, w = 0;
    for (let k = i - r; k <= i + r; k++) { const v = r + 1 - Math.abs(k - i), q = line[k]!; x += q[0] * v; y += q[1] * v; z += q[2] * v; w += v; }
    return [x / w, y / w, z / w];
  };
  const fits = (i: number, at: Point): boolean => { const f = floorAt(g, ...at, 1.5); return f >= 0 && walls[f]! >= Math.min(2, walls[leg[i]!]! * 0.7); };
  for (let pass = 0; pass < 2; pass++) {
    const reach = line.map((_, i) => { let r = Math.min(16, i, n - 1 - i); while (r > 0 && !fits(i, middle(i, r))) r -= r > 6 ? 2 : 1; return r; }); // the ends stay where they are
    for (let i = 1; i < n; i++) reach[i] = Math.min(reach[i]!, reach[i - 1]! + 1);
    for (let i = n - 2; i >= 0; i--) reach[i] = Math.min(reach[i]!, reach[i + 1]! + 1);
    line = line.map((_, i) => middle(i, reach[i]!));
  }
  return line;
}

/** The floors walked going straight from one to another (null: something's between them). */
function straight(g: Inside, from: number, to: number): number[] | null {
  const r0 = (g.cell[from]! / g.cols) | 0, k0 = g.cell[from]! - r0 * g.cols, r1 = (g.cell[to]! / g.cols) | 0, k1 = g.cell[to]! - r1 * g.cols, n = Math.max(Math.abs(r1 - r0), Math.abs(k1 - k0)), list: number[] = [];
  let f = from, r = r0, k = k0;
  for (let i = 1; i <= n; i++) {
    const rr = Math.round(r0 + ((r1 - r0) * i) / n), kk = Math.round(k0 + ((k1 - k0) * i) / n);
    f = g.next[f * 8 + DIR[(rr - r) * 3 + kk - k + 4]!]!;
    if (f < 0) return null;
    list.push(f); r = rr; k = kk;
  }
  return f === to ? list : null;
}
const DIR = [4, 0, 5, 2, -1, 3, 6, 1, 7]; // a floor's neighbours (Inside.next) by row and column: up-left, up, up-right, left...
/** One line where the way comes back the way it went: stretches that run along each other within SAME yards, nothing
 *  between them, are drawn together to the middle. Its stops stay where they are. */
const SAME = 10;
function bundle(g: Inside, way: number[], line: Point[], stops: Set<number>): Point[] {
  const key = (x: number, y: number): string => `${Math.floor(x / SAME)},${Math.floor(y / SAME)}`, near = new Map<string, number[]>(), walked = [0];
  line.forEach((p, i) => {
    if (i) walked.push(walked[i - 1]! + Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]));
    const k = key(p[0], p[1]), l = near.get(k); if (l) l.push(i); else near.set(k, [i]);
  });
  // For each place, the nearest one of every other stretch beside it.
  const beside = line.map((p, i) => {
    const by: [number, number][] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of near.get(key(p[0] + a * SAME, p[1] + b * SAME)) ?? []) {
      const q = line[j]!, d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < SAME && Math.abs(q[2] - p[2]) < 3 && Math.abs(walked[i]! - walked[j]!) > 1.5 * SAME) by.push([j, d]);
    }
    by.sort((a, b) => a[0] - b[0]);
    const best: [number, number][] = [];
    by.forEach(([j, d], k) => { const last = best[best.length - 1]; if (!last || walked[j]! - walked[by[k - 1]![0]]! > 2) best.push([j, d]); else if (d < last[1]) best[best.length - 1] = [j, d]; });
    return best.filter(([j]) => straight(g, way[i]!, way[j]!)).map(([j]) => j);
  });
  let now = line;
  for (let round = 0; round < 24; round++) now = now.map((p, i): Point => {
    const l = beside[i]!;
    if (!l.length || stops.has(i)) return p;
    const at = (a: 0 | 1 | 2): number => (p[a] + l.reduce((t, j) => t + now[j]![a], 0)) / (l.length + 1);
    return [at(0), at(1), at(2)];
  });
  // Easing over to the middle and back, and no kinks where they join.
  const mean = (list: Point[], i: number, most: number): Point => {
    const r = Math.min(most, i, list.length - 1 - i), sum: Point = [0, 0, 0];
    for (let k = i - r; k <= i + r; k++) for (const a of [0, 1, 2] as const) sum[a] += list[k]![a] / (2 * r + 1);
    return sum;
  };
  const off = line.map((p, i): Point => [now[i]![0] - p[0], now[i]![1] - p[1], now[i]![2] - p[2]]);
  let eased = line.map((p, i): Point => { const o = mean(off, i, 8); return [p[0] + o[0], p[1] + o[1], p[2] + o[2]]; });
  for (const most of [6, 4]) eased = eased.map((p, i) => (stops.has(i) ? p : mean(eased, i, most)));
  return eased;
}

export interface Pull { at: number; boss: number; packs: Pack[] }
const MOST = 8, SOON = 16, CLOSE = 24;
/** The packs pulled, put together the way a group does: packs reached within SOON yards of walking and CLOSE to each other
 *  are one pull, up to MOST mobs and one boss. In order. */
export function pullsOf(r: Route): Pull[] {
  const places = r.line, walked = [0];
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

const OVER = 14, STOREY = 9, CROSS = 30, FEW = 3; // yards beside, yards above, yards of way; pulls
/** Cuts a way wherever it goes on above or below itself (CROSS yards of it), so that a map from above shows each part without
 *  another on top: where each starts. A part of fewer than FEW pulls, such as a flight of stairs, goes with the one before. */
export function partsOf(way: Point[], pulls: number[]): number[] {
  const key = (x: number, y: number): string => `${x},${y}`, square = (v: number): number => Math.floor(v / OVER), starts = [0];
  let seen = new Map<string, Point[]>(), above = 0, from = -1;
  for (let i = 0; i < way.length; i++) {
    const p = way[i]!, x = square(p[0]), y = square(p[1]);
    let over = false;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) over ||= (seen.get(key(x + a, y + b)) ?? []).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < OVER && Math.abs(p[2] - q[2]) > STOREY);
    if (over) { if (from < 0) { from = i; above = 0; } else above += Math.hypot(p[0] - way[i - 1]![0], p[1] - way[i - 1]![1]); } else from = -1;
    if (over && above > CROSS) { starts.push(from); i = from; seen = new Map(); from = -1; }
    const here = way[i]!, k = key(square(here[0]), square(here[1])), l = seen.get(k);
    if (l) l.push(here); else seen.set(k, [here]);
  }
  for (let k = starts.length - 1; k >= 0; k--) {
    const n = pulls.filter((at) => at >= starts[k]! && at < (starts[k + 1] ?? Infinity)).length;
    if (n < FEW && starts.length > 1) starts.splice(Math.max(k, 1), 1);
  }
  return starts;
}

/** The floors within `reach` yards of the way and the packs, as squares a yard wide: [east, south, height] yards from a corner. */
export function floorsNear(r: Pick<Route, 'g' | 'way' | 'packs'>, reach: number, [maxX, maxY]: [number, number]): [number, number, number][] {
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
