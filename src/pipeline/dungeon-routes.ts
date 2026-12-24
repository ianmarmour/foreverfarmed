// The run most groups do of each dungeon: the quickest through its bosses, fighting only the packs in the way, with the
// optional bosses and quest stops that are close. Per dungeon with known spawns, public/data/dungeon-maps/<dungeon>.json:
// the route over the dungeon's real floors (lib/dungeon-route.ts), what it pulls and what it walks past, on the game's own
// map picture (.webp), and its floors for the 3D view. And for all of them dungeon-runs.json (what a run kills and how far
// it walks) and dungeon-pools.json (everything it drops).
// Which bosses groups go for is recorded: Wowhead's counts of looted corpses (source/wowhead.json). Those also tell how much
// trash real runs kill (a boss's corpse is looted by all five, a trash mob's by one), printed beside each route's to check
// it. The quests, and what each needs, are AllTheThings'.
// A dungeon is worked out again only when its spawns, those counts or a client file it reads change; the client's files stay in
// state/client (not kept on the branches).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DungeonFloors, DungeonMap, DungeonPool, DungeonPools, DungeonRuns, DungeonsFile, DungeonSpawns, DungeonSpot, MobRow, PoolChunk, Version, WowheadFile } from '../shared/types.d.ts';
import { attDungeon, attDungeonNames, attQuests } from './lib/att.ts';
import { loadClassic } from './lib/classic.ts';
import { isUnchanged, openClientFiles, trackClientFiles } from './client/client-files.ts';
import { pictureOf, solidsOf } from './lib/dungeon-map.ts';
import { boxOf, findRoute, floorsNear, partsOf, pullsOf, type Pack, type Run, type Spawn } from './lib/dungeon-route.ts';
import { floorAt, spread } from './lib/inside.ts';
import { OUT, ROOT, STATE, logger, readJson, round, writeJson } from './lib/util.ts';

const VERSION = 24; // bump when the rules change, to work every dungeon out again
const log = logger('dungeon-routes');
const dir = path.join(STATE, 'dungeons'), outDir = path.join(OUT, 'dungeon-maps');
const D = readJson<DungeonsFile | null>(path.join(OUT, 'dungeons.json'), null), S = readJson<DungeonSpawns | null>(path.join(dir, 'spawns.json'), null);
if (!D || !S) throw new Error('public/data/dungeons.json or state/dungeons/spawns.json is missing: run npm run pipeline -- dungeons first');
const mobs = new Map(readJson<MobRow[]>(path.join(OUT, 'loot', 'mobs.json'), []).map((m) => [m[0], m]));
const WH = readJson<WowheadFile>(path.join(ROOT, 'source', 'wowhead.json'), {});
const C = loadClassic(), names = attDungeonNames(path.join(STATE, 'src'));
const nameOf = (id: number): string => mobs.get(id)?.[1] ?? names.get(id) ?? '';
const looted = (id: number): number | undefined => WH[`npc:${id}`]?.drops?.of;

type Point = [number, number, number];
type Shut = [number, number, number, number?];
/** Where a player stands after the entrance portal (CMaNGOS areatrigger_teleport). */
const DOORS: Record<string, Point> = {
  'The Stockade': [48.98, 0.48, -16.39], 'Ragefire Chasm': [0.8, -8.23, -15.53], 'Shadowfang Keep': [-228.19, 2111.41, 76.89], 'The Deadmines': [-14.57, -385.48, 62.46],
  'Wailing Caverns': [-158.44, 131.6, -74.26], 'Razorfen Kraul': [1942.27, 1544.23, 83.31], 'Blackfathom Deeps': [-150.23, 106.59, -39.78], Uldaman: [-228.86, 46.1, -46.02],
  Gnomeregan: [-329.1, -3.21, -152.85], 'Sunken Temple': [-315.9, 100.2, -131.85], 'Razorfen Downs': [2593.68, 1111.23, 50.95], "Zul'Farrak": [1212.67, 842.04, 8.93],
  'Scarlet Monastery Graveyard': [1687.27, 1050.09, 18.68], 'Scarlet Monastery Library': [253.67, -206.62, 18.68], 'Scarlet Monastery Armory': [1608.1, -318.92, 18.67], 'Scarlet Monastery Cathedral': [853.18, 1319.18, 18.67],
  'Lower Blackrock Spire': [78.35, -226.84, 49.77], 'Upper Blackrock Spire': [78.35, -226.84, 49.77], 'Blackrock Depths': [456.93, 34.09, -68.09], Scholomance: [190.82, 126.33, 137.23],
  'Stratholme Live': [3392.84, -3364.44, 142.97], 'Stratholme Undead': [3590.87, -3643.22, 138.49], Maraudon: [755.08, -617.7, -32.92],
  "The Shaper's Terrace": [-5908.3, -998.3, 8.6], 'Hall of Thanes': [-103.8, 5.3, 510.9], 'Ruins of Lordaeron': [1799, 133, 70.5], // by the pond everyone jumps into; the foot of the stairs from Ironforge; the castle's ramparts
  'City of Dalaran': [380.5, 527.5, 42.5], 'Excavation Site: Wetlands': [-3704, -2417, 165.2], // the sewer pipe; the top of the slope into the marsh
  'Alcaz Prison': [-8797, 2806, 39.9], 'The Drowned City': [-13270, 2060, -68.6], "Krol'dok Stronghold": [-7655, -3712, 157.8], 'Blackmaw Hold': [3300, 3872, 284],
  'Dire Maul East': [47.45, -153.67, -2.71], 'Dire Maul West': [-65.66, 159.56, -3.46], 'Dire Maul North': [254.92, -19.46, -2.56],
};
/** Doors that stay closed, by the way a written guide goes round them (Warcraft Tavern's): Faldrim's hall is entered from the
 *  west corridor and left by the south-eastern one; the sewers' left path is locked; nobody climbs the banks between the
 *  raptors' thicket and the last ruins, but goes round by the dig site. The fourth number: how many yards around are shut (5). */
const SHUT: Record<string, Shut[]> = {
  'City of Dalaran': [[366, 345, 75]], 'Excavation Site: Wetlands': [[-3930, -1855, 154, 110], [-3962, -2010, 155, 50]], 'Hall of Thanes': [[9, 0, 500], [99, 0, 500], [-12, -30, 487]],
};
/** Steps and jumps everyone makes that are longer than a route tries by itself, from and to: on and off Blackmaw Hold's suspended
 *  bridge, and down the hole into its last boss's pool. */
const JUMPS: Record<string, [Point, Point][]> = { 'Blackmaw Hold': [[[3462, 3433, 297.7], [3462, 3420, 299]], [[3462, 3350, 300.1], [3462, 3340, 306.4]], [[3428, 2942, 135.7], [3462, 2962, -62.8]]] };
/** Where a script brings a boss (or moves him before he's fought), from CMaNGOS' scripts and summon tables; for one that
 *  comes with another mob, that mob. */
const SCRIPTED: Record<number, Point | number> = {
  643: 642, // Sneed climbs out of his shredder
  6575: 3975, // Herod's trainees
  1853: [180.77, -5.43, 75.57], 10506: [309.7, 93.5, 101.7], 14516: [135.5, 155.2, 92.2], 16118: [-21.7, 141.4, 83.9], // Gandling, Kirtonos, Darkreaver, Kormok
  7228: [-235.7, 309.6, -47.6], // Ironaya
  3654: [150.94, 262.8, -103.9], 5762: [140.6, 228, -100.5], // Mutanus, Deviate Moccasin
  12876: [-782.02, -63.59, -45.09], // Baron Aquanis
  8580: [-466.51, 95.2, -189.65], 8440: [-466.87, 272.31, -90.74], 8438: 8440, 8497: 8440, 5720: [-428.5, 117.5, -58.2], 5721: [-422.6, 69, -57.8], // Atal'alarion, Shade of Hakkar and his, Weaver, Dreamscythe
  7273: [1667.5, 1190.6, -2.8], 7275: [1884, 1201.7, 9], 7796: 7275, // Gahz'rilla, Sezz'ziz, Nekrum
  7361: [-489.4, -87.6, -147.8], 6215: 7361, // Grubbis and Chomper
  7355: [2552.44, 856.98, 51.5], 7356: [2582.79, 954.39, 52.48], // Tuten'kash, Plaguemaw
  10808: [3614.7, -3187.64, 131.41], 11058: [3487.1, -3289.7, 131.8], 11120: [3571.2, -3003.7, 125], 16101: [3421.2, -3056.5, 136.5], // Timmy, Fras Siabi, Crimson Hammersmith, Jarien
  10435: [4068.28, -3535.68, 122.77], 10439: [4032.64, -3378.55, 119.75], 11121: [3820.7, -3706.2, 143.5], // Barthilas (runs to the Slaughterhouse), Ramstein, Black Guard Swordsmith
  9027: [644.3, -175.99, -53.74], 9028: 9027, 9029: 9027, 9030: 9027, 9031: 9027, 9032: 9027, // the Ring of Law: one of six
  9476: [821.91, -338.38, -50.13], 9537: [856.09, -149.75, -49.67], 9541: 9537, // Doomgrip, Hurley Blackbreath and his cronies
  9398: [379.5, -192, -69.7], 9437: [815.3, -168.7, -49.7], 9438: [862.5, -309.7, -49.9], 9443: [802.8, -245.2, -43.2], 9445: 9443, // Twilight's Hammer Executioner, dark keepers and guards
  10268: [-194, -338, 65], 10584: [-24, -391.9, 48.6], 16080: [-16.8, -454.4, -18.6], // Gizrul (runs to the group in Halycon's den), Urok, Mor Grayhoof
  10264: [51.11, -266.05, 92.88], 10339: [163.62, -420.33, 110.47], 10429: 10339, 10447: 10339, 10742: 10339, 16042: [57.6, -537.3, 110.9], // Solakar; Gyth, Rend and their waves in the stadium; Valthalak
  16097: [261.1, -437.2, -120], 14351: [546, 535.3, 25.5], // Isalien, Gordok Bushwacker
};
/** What has to be dead before a boss can be fought, by CMaNGOS' instance scripts: its kinds of mob, how many (all, when
 *  there's no number), and of those only the ones within 10 yards of some places. */
const GATES: { dungeon: string; before: number; mobs: number[]; need?: number; near?: Point[] }[] = [
  { dungeon: 'Sunken Temple', before: 5710, mobs: [5712, 5713, 5714, 5715, 5716, 5717] }, // the trolls on the balconies: Jammal'an's barrier
  { dungeon: 'Dire Maul West', before: 11496, mobs: [11480, 11483] }, // the guards of the five pylons: Immol'thar's force field
  { dungeon: 'Blackrock Depths', before: 9938, mobs: [9956], need: 2 }, // two torches for the Lyceum's braziers: Magmus' doors
  { dungeon: 'Stratholme Undead', before: 10439, mobs: [10399, 10416, 10417] }, // the ziggurats' acolytes, and the abominations before Ramstein
  { dungeon: 'Upper Blackrock Spire', before: 9816, mobs: [9818, 9819], near: [[155.3, -286.1, 70.9], [155.3, -353, 70.8], [215.2, -334.7, 76.8], [125.4, -340.5, 70.9], [228.8, -301.5, 76.9], [124.8, -298, 70.9], [192.7, -258.4, 76.9]] }, // the seven rune rooms: the way to Emberseer
  { dungeon: 'Upper Blackrock Spire', before: 9816, mobs: [10316] }, // who holds Emberseer
  { dungeon: 'Razorfen Kraul', before: 4422, mobs: [4625] }, // the ward keepers: Agathelos' ward
  { dungeon: 'Uldaman', before: 2748, mobs: [4857] }, // the stone keepers: the way to Archaedas
  { dungeon: "The Shaper's Terrace", before: 261809, mobs: [261974, 262297, 272561, 262081] }, // the four panels' raptors: Nanaya's
];
/** Bosses only there, or only fought, once another is dead: Zul'Farrak's pyramid (the Executioner's key opens the cages, the
 *  waves end with Sezz'ziz and Nekrum, then Bly turns on the group), Gizrul (Halycon's death calls him), Magmus (his way is
 *  through the Seven), Vitrix (Tor'Rel patrols the path by his gate). */
const AFTER: Record<number, number> = { 7275: 7274, 7796: 7274, 7604: 7275, 10268: 10220, 9938: 9039, 272561: 261811, 257016: 255391, 256236: 255391, 260202: 260042 };
/** The client's order of a dungeon's fights, put right: Balnazzar's, last of the living side, starts with Dathrohan, and the
 *  Unforgiven by the gate is numbered after him; Eranikus only wakes when Jammal'an is dead; the new
 *  dungeons' as the written guides go, where the client's is another or gives a boss another name. */
const ORDER: Record<number, number> = {
  10812: 6600, 10516: 1500, 5709: 8000,
  255997: 0, 255391: 100, // Alcaz Prison
  263886: 500, 260202: 3000, 259281: 4000, 264773: 4700, 258968: 5000, // the Drowned City, Krol'dok Stronghold
  247206: 1, 247195: 2, 247198: 3, 247231: 4, 247209: 5, 247207: 6, 247234: 7, // Blackmaw Hold
};
const SURE = 0.75; // a boss at least this many runs have is there every run
const GOAL = 0.5; // killed at least this often next to the most killed ones: what groups go for
const NEAR = 25; // yards: chests and nodes this close to the way are taken along
const FLOORS = 34; // yards around the way and the packs drawn in 3D

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const total = (list: number[]): number => list.reduce((s, x) => s + x, 0);
const standing = new Map(Object.entries(S.runs).map(([name, r]) => { const n = new Map<number, number>(); for (const [id, , , , w] of r.mobs) n.set(id, (n.get(id) ?? 0) + w); return [name, n]; }));
/** How often a dungeon is run: its three most killed bosses' corpses looted (five a run). */
const often = new Map(Object.keys(S.runs).map((name) => { const top = (D[name]?.bosses ?? []).map((id) => looted(id) ?? 0).sort((a, b) => b - a).slice(0, 3); return [name, top.length ? total(top) / top.length : 0]; }));

const FEW = 3; // a quest's mob or object at more spots than this isn't a stop: a run comes by enough of them
/** The quest stops of a dungeon's run: where what its quests need stands (a giver, a mob, an object, what holds an item). */
function questStops(name: string): { target: string; quests: string[]; at: Point[] }[] {
  const { map, place } = S!.runs[name]!, wings = Object.entries(S!.runs).filter(([, r]) => r.map === map);
  // In a dungeon of several runs a spot belongs to the one with the nearest mob.
  const mine = ([x, y, z]: Point): boolean => wings.length < 2 || wings.map(([n, r]): [number, string] => [Math.min(...r.mobs.map((m) => Math.hypot(m[1] - x, m[2] - y, (m[3] - z) * 2))), n]).sort((a, b) => a[0] - b[0])[0]![1] === name;
  const stops = new Map<string, { target: string; quests: string[]; at: Point[] }>();
  for (const q of attQuests(path.join(STATE, 'src'), place)) for (const [kind, id] of q.needs) {
    const objects = kind === 'o' ? [id] : kind === 'i' ? Object.keys(C.objects).filter((o) => C.objects[+o]!.loot[id]).map(Number) : [];
    const targets: [string, Point[]][] = kind === 'n' ? [[nameOf(id), (C.inside[id] ?? []).filter((p) => p[0] === map).map((p) => [p[1], p[2], p[3]])]]
      : objects.map((o) => [C.objects[o]?.name ?? C.fixtures[o]?.[0] ?? '', [...(C.nodes[o] ?? []).map((p) => p.slice(0, 4)), ...(C.fixtures[o]?.[1] ?? [])].filter((p) => p[0] === map).map((p) => p.slice(1) as Point)]);
    for (const [target, at] of targets) {
      const here = at.filter(mine), key = JSON.stringify(here), was = stops.get(key);
      if (!target || !here.length || at.length > FEW) continue;
      if (was) { if (!was.quests.includes(q.name)) was.quests.push(q.name); } else stops.set(key, { target, quests: [q.name], at: here });
    }
  }
  return [...stops.values()];
}

/** What a dungeon's route is worked out from. */
function runOf(name: string): { run: Run; ordered: (id: number) => boolean; rate: (id: number) => number; also: Spawn[]; stops: ReturnType<typeof questStops>; facts: unknown } {
  const d = D![name]!, { map, place, mobs: stand } = S!.runs[name]!, calm = new Set(S!.runs[name]!.calm), listed = new Set(attDungeon(path.join(STATE, 'src'), place).bosses), bosses = new Set(d.bosses), here = standing.get(name)!, top = often.get(name)!;
  // Corpses a kind of mob would leave to loot if every run (of every part of the map it stands in) killed all of it.
  const wings = Object.keys(S!.runs).filter((n) => S!.runs[n]!.map === map);
  const all = (id: number): number => total(wings.map((n) => (standing.get(n)!.get(id) ?? 0) * often.get(n)!)) / 5;
  const seen = [...here.keys()].filter((id) => !bosses.has(id) && looted(id) !== undefined), usual = seen.length ? Math.min(1, total(seen.map((id) => looted(id)!)) / Math.max(1, total(seen.map(all)))) : Math.min(1, 5 / (S!.missed || 5));
  const rate = (id: number): number => (looted(id) === undefined || !all(id) ? usual || 1 : Math.min(1, (looted(id)! + 5 * usual) / (all(id) + 5)));
  const n = new Map(d.mobs), sum = (id: number): number => here.get(id) ?? 0;
  const want = (id: number): number => (bosses.has(id) ? 0 : (here.get(id) ?? 0) * rate(id));
  const goal = (id: number): boolean => bosses.has(id) && (n.get(id) ?? 0) >= SURE && (looted(id) === undefined || looted(id)! >= top * GOAL);
  const at = (id: number): Point | undefined => { const p = SCRIPTED[id]; return typeof p === 'number' ? (at(p) ?? stand.find(([m]) => m === p)?.slice(1, 4) as Point | undefined) : p; };
  const moved = [...here.keys()].filter((id) => SCRIPTED[id]);
  // A boss counts for as often as it's there.
  const spawns = stand.filter(([id]) => !moved.includes(id)).map(([id, x, y, z, w, roams]): Spawn => ({ id, at: [x, y, z], n: bosses.has(id) ? round(w * Math.min(1, (n.get(id) ?? 0) / sum(id)), 3) : w, ...(roams === undefined ? {} : { roams }) })).filter((s) => s.n > 0);
  const gates = GATES.filter((x) => x.dungeon === name).map((x) => ({ before: x.before, need: x.need ?? Infinity,
    spawns: spawns.filter((s) => x.mobs.includes(s.id) && (!x.near || x.near.some((p) => Math.hypot(p[0] - s.at[0], p[1] - s.at[1], p[2] - s.at[2]) < 12))) }));
  const brought = d.mobs.filter(([id]) => !here.has(id) || moved.includes(id));
  const scripted = brought.flatMap(([id, c]): Spawn[] => { const p = at(id); return p ? [{ id, at: p, n: c }] : []; }), also = brought.filter(([id]) => !at(id)).map(([id, c]): Spawn => ({ id, at: [0, 0, 0], n: c }));
  const fact = (id: number): { level: number; hp: number; calm: boolean; weak: boolean } => { const m = mobs.get(id), level = m?.[3] || d.lv[1]; return { level, hp: m?.[15] || (42 * level + 40) * (m?.[4] ? 3 : 1), calm: calm.has(id), weak: !!m && !m[4] }; };
  const ids = [...new Set([...spawns, ...scripted].map((s) => s.id))], stops = questStops(name);
  const option = (id: number): boolean => bosses.has(id) && !goal(id) && (n.get(id) ?? 0) >= SURE;
  return {
    run: { door: DOORS[name]!, ...(SHUT[name] ? { shut: SHUT[name] } : {}), ...(JUMPS[name] ? { jumps: JUMPS[name] } : {}), spawns, scripted, quests: stops.map((s, i) => ({ key: String(i), at: s.at })), gates, level: d.lv[1] || 60, mob: fact, boss: (id) => bosses.has(id), goal, option, order: () => -1, after: (id) => AFTER[id] ?? 0, want },
    // One a quest summons has no place in the order.
    ordered: (id) => here.has(id) || listed.has(id) || id in ORDER, rate, also, stops, facts: [map, DOORS[name], ...(SHUT[name] ? [SHUT[name]] : []), ...(JUMPS[name] ? [JUMPS[name]] : []), spawns, scripted, also, stops, gates, d.lv, ids.map((id) => [id, fact(id), bosses.has(id), goal(id), AFTER[id] ?? 0, round(want(id), 1), ...(id in ORDER ? [ORDER[id]] : [])]), S!.runs[name]!.things, d.boxes.map((b) => b[5])],
  };
}

const done = readJson<{ build?: string; runs?: Record<string, { build: string; key: string; inputs: string[] }> }>(path.join(dir, 'done.json'), {});
const client = openClientFiles({ dataFolder: OUT, stateFolder: STATE, log });
const started = Date.now(), BUDGET = (Number(process.env.DUNGEON_MINUTES) || 8) * 60_000;
const only = process.env.DUNGEONS?.split(',');
let worked = 0, later = 0;
/** Read again before writing: dungeons can be worked out by several processes at once (DUNGEONS=a,b). */
function save(name: string, was: { build: string; key: string; inputs: string[] }): void {
  writeJson(path.join(dir, 'done.json'), { build: client.build, runs: { ...readJson<typeof done>(path.join(dir, 'done.json'), {}).runs, [name]: was } });
}
for (const name of Object.keys(S.runs)) {
  if (!DOORS[name] || (only && !only.includes(name))) continue;
  const { run, ordered, rate, also, stops: quests, facts } = runOf(name), file = path.join(outDir, `${slug(name)}.json`);
  const key = crypto.createHash('sha1').update(JSON.stringify([VERSION, facts])).digest('hex').slice(0, 16), was = done.runs?.[name];
  // After a new build of the client the files it was worked out from are fetched again and compared.
  if (was?.key === key && fs.existsSync(file) && (was.build === client.build || (await isUnchanged(client, was.inputs).catch(() => false)))) { save(name, { ...was, build: client.build }); continue; }
  if (Date.now() - started > BUDGET) { later++; continue; }
  try {
    const t0 = Date.now(), from = trackClientFiles(client), { map, things } = S.runs[name]!;
    // A few dungeons have their fights listed for several difficulties, some only in part: the fullest list, the last of equals.
    const lists = new Map<string, Record<string, string>[]>();
    for (const r of await from.client.findRows('DungeonEncounter', 'MapID', map)) { const k = r.DifficultyID ?? ''; lists.set(k, [...(lists.get(k) ?? []), r]); }
    const enc = [...lists.values()].reduce((a, b) => (b.length >= a.length ? b : a), []), order = new Map(enc.map((r) => [(r.Name_lang ?? '').toLowerCase(), Number(r.OrderIndex)]));
    run.order = (id) => (!ordered(id) ? -1 : ORDER[id] ?? order.get((mobs.get(id)?.[1] ?? '').toLowerCase()) ?? -1);
    const [least, most] = boxOf(run), r = findRoute(run, await solidsOf(from.client, map, [least[0], least[1], most[0], most[1]]));
    // The picture's corner (north-west) and size: the way and the packs, with some of what's around.
    const way = r.line, all = [...way, ...r.packs.flatMap((p) => p.mobs.map((m) => m.at))];
    const edge = (k: 0 | 1, sign: 1 | -1): number => Math.ceil(all.reduce((m, p) => Math.max(m, sign * p[k]), -Infinity)) + FLOORS;
    const north = edge(0, 1), west = edge(1, 1), size: [number, number] = [edge(1, -1) + west, edge(0, -1) + north];
    const page = (p: readonly number[]): Point => [round(west - p[1]!, 1), round(north - p[0]!, 1), round(p[2]!, 1)];
    const squares = floorsNear(r, FLOORS, [north, west]);
    const draw = async (near: Point[], file: string): Promise<number> => {
      const { image, pieces } = await pictureOf(from.client, map, [north - size[1], west - size[0], north, west], ([x0, y0, z0, x1, y1, z1]) => near.some(([e, s, z]) => north - s >= x0 && north - s <= x1 && west - e >= y0 && west - e <= y1 && z >= z0 - 2 && z <= z1));
      await image.resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(outDir, file));
      return pieces;
    };
    fs.mkdirSync(outDir, { recursive: true });
    const pieces = await draw(squares, `${slug(name)}.webp`);
    const low = squares.reduce((m, q) => Math.min(m, q[2]), Infinity), bits = new Int16Array(squares.length * 3);
    squares.forEach(([e, s, z], i) => bits.set([e, s, Math.round((z - low) * 20)], i * 3));
    writeJson(path.join(outDir, `${slug(name)}.floors.json`), [round(low, 2), Buffer.from(bits.buffer).toString('base64')] satisfies DungeonFloors);
    // The way, a point every few yards and wherever something is pulled.
    const pulls = pullsOf(r), stops = new Set([...pulls, ...r.quests].map((p) => p.at)), kept = way.map((_, i) => i).filter((i) => i % 5 === 0 || i === way.length - 1 || stops.has(i)), at = new Map(kept.map((i, k) => [i, k]));
    const walked = [0];
    for (let i = 1; i < way.length; i++) walked.push(walked[i - 1]! + Math.hypot(way[i]![0] - way[i - 1]![0], way[i]![1] - way[i - 1]![1]));
    // Where it passes over itself, a part at a time, each with a picture of its own rooms only.
    const parts = partsOf(way, pulls.map((p) => p.at)), partAt = (i: number): number => parts.findLastIndex((from) => i >= from);
    for (const old of fs.readdirSync(outDir)) if (new RegExp(`^${slug(name)}\\.\\d+\\.webp$`).test(old)) fs.unlinkSync(path.join(outDir, old));
    if (parts.length > 1) for (const [k, start] of parts.entries()) {
      const mine = { g: r.g, way: r.way.slice(start, parts[k + 1]), packs: r.packs.filter((p) => p.at >= 0 && partAt(p.at) === k) };
      await draw(floorsNear(mine, FLOORS, [north, west]), `${slug(name)}.${k + 1}.webp`);
    }
    for (const i of parts) if (!at.has(i)) at.set(i, at.get(kept.find((q) => q >= i)!)!);
    const spots = (packs: Pack[]): DungeonSpot[] => {
      const by = new Map<string, DungeonSpot>();
      for (const m of packs.flatMap((p) => p.mobs)) { const p = page(m.at), k = p.join(), s = by.get(k); if (s) s[3].push([m.id, m.n]); else by.set(k, [...p, [[m.id, m.n]]]); }
      return [...by.values()];
    };
    const left = r.packs.filter((p) => p.at < 0 && !p.scripted), missing = [...also, ...r.lost, ...r.packs.filter((p) => p.at < 0 && p.scripted && p.off === Infinity).flatMap((p) => p.mobs)];
    const kills = new Map<number, number>();
    for (const m of [...pulls.flatMap((p) => p.packs.flatMap((q) => q.mobs)), ...missing.map((m) => ({ ...m, n: m.n * (run.boss(m.id) ? 1 : rate(m.id)) }))]) kills.set(m.id, (kills.get(m.id) ?? 0) + m.n);
    const off = spread(r.g, [...r.way, ...pulls.flatMap((p) => p.packs.map((q) => q.floor))], NEAR), boxes = D[name]!.boxes.map(() => 0);
    for (const [id, x, y, z, n] of things) { const f = floorAt(r.g, x, y, z, 5), i = D[name]!.boxes.findIndex((b) => b[5] === id); if (f >= 0 && off[f]! < Infinity) boxes[i]! += n; }
    const out: DungeonMap = {
      size, way: kept.map((i) => page(way[i]!)), walked: kept.map((i) => Math.round(walked[i]!)),
      pulls: pulls.map((p) => ({ at: at.get(p.at)!, ...(p.boss ? { boss: p.boss } : {}), spots: spots(p.packs) })),
      quests: r.quests.map((q) => [at.get(q.at)!, page(q.spot), quests[+q.key]!.target, quests[+q.key]!.quests]),
      left: left.map((p) => ({ off: Number.isFinite(p.off) ? Math.round(p.off) : -1, spots: spots([p]) })),
      also: missing.map((m) => [m.id, round(m.n * (run.boss(m.id) ? 1 : rate(m.id)), 2)]),
      ...(parts.length > 1 ? { parts: parts.map((i) => at.get(i)!) } : {}),
      run: { mobs: [...kills].map(([id, n]) => [id, round(n, 2)]), boxes: boxes.map((n) => round(n, 2)), walk: Math.round(r.yards), map: slug(name) },
    };
    writeJson(file, out);
    save(name, { build: client.build, key, inputs: [...(await from.listInputs())] });
    worked++;
    const trash = (list: [number, number][]): number => total(list.filter(([id]) => !run.boss(id)).map(([, n]) => n));
    const recorded = total([...standing.get(name)!].filter(([id]) => !run.boss(id)).map(([id, n]) => n * rate(id)));
    log(`${name}: ${pulls.length} pulls, ${left.length} packs left; trash ${Math.round(trash(out.run.mobs))} of ${Math.round(trash(D[name]!.mobs))} (recorded ${Math.round(recorded)}), ${Math.round(r.yards)} yards, ${squares.length} floor squares, ${pieces} pictures, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    log(`   ${pulls.filter((p) => p.boss).map((p) => nameOf(p.boss)).join(' > ')}${r.skipped.length ? ` | skipped: ${r.skipped.map(nameOf).join(', ')}` : ''}${r.missed.length ? ` | CAN'T REACH: ${[...new Set(r.missed)].map(nameOf).join(', ')}` : ''}${r.quests.length ? ` | quests: ${r.quests.map((q) => quests[+q.key]!.target).join(', ')}` : ''}`);
    if (missing.length) log(`   nowhere on the map: ${missing.map((m) => `${nameOf(m.id)} ${round(m.n, 2)}`).join(', ')}`);
  } catch (e) {
    log(`${name}: ${e instanceof Error ? e.message : e} (kept as it was)`);
  }
}
log(`${worked} dungeons worked out${later ? `, ${later} left for the next run (out of time)` : ''}`);

// Every dungeon's run, and everything it drops: its bosses' loot tables combined and its trash's.
const runs: DungeonRuns = {};
for (const [name, d] of Object.entries(D)) {
  const m = readJson<DungeonMap | null>(path.join(outDir, `${slug(name)}.json`), null), boss = new Set(d.bosses);
  // Without a map: a boss as often as groups kill it next to the others.
  const kills = (d.bosses ?? []).map((id) => looted(id) ?? 0).filter((k) => k > 0).sort((a, b) => a - b), usual = kills[kills.length >> 1] ?? 0;
  const killed = (id: number): number => { const share = looted(id) && usual ? looted(id)! / usual : 1; return share >= SURE ? 1 : share; };
  runs[name] = m?.run ?? { mobs: d.mobs.map(([id, n]) => [id, boss.has(id) ? round(n * (n < 1 ? 1 : killed(id)), 2) : round(n * Math.min(1, 5 / (S.missed || 5)), 2)]), boxes: d.boxes.map((b) => b[3]) };
}
writeJson(path.join(OUT, 'dungeon-runs.json'), runs);
const tables: PoolChunk = {};
for (let i = 0; i < readJson<Version | null>(path.join(OUT, 'loot', 'version.json'), null)!.pools; i++) Object.assign(tables, readJson<PoolChunk>(path.join(OUT, 'loot', `pool/${i}.json`), {}));
const pools: DungeonPools = {};
for (const [name, d] of Object.entries(D)) {
  const bosses = new Set(d.bosses), n = new Map(d.mobs), run = new Map(runs[name]!.mobs), ids = [...new Set([...n.keys(), ...run.keys()])];
  const combined = (boss: boolean, table: 'l' | 's'): DungeonPool => {
    const units = new Map<number, [number, number]>();
    for (const id of ids) if (bosses.has(id) === boss)
      for (const [item, , perKill, f] of tables[id]?.[table] ?? []) {
        if (f & 1 || !perKill) continue;
        const u = units.get(item) ?? [0, 0];
        units.set(item, [u[0] + perKill * (n.get(id) ?? 0), u[1] + perKill * (run.get(id) ?? 0)]);
      }
    return [...units].map(([item, [full, some]]) => [item, +full.toPrecision(4), +some.toPrecision(4)]);
  };
  pools[name] = { boss: combined(true, 'l'), trash: combined(false, 'l'), skins: { boss: combined(true, 's'), trash: combined(false, 's') } };
}
writeJson(path.join(OUT, 'dungeon-pools.json'), pools);
