// Builds the loot side of the site, our own WoW Forever loot database:
//   public/data/loot/items.json          every item: name, quality, category, icon, vendor price, where to get it
//   public/data/loot/mobs.json           every mob: level, rank, place, spawns, respawn, coin, notable drops
//   public/data/loot/pool/<n>.json       every mob's FULL loot pool (every item it can drop), split in chunks
//   public/data/loot/names/<lang>.json   item and mob names in each language
//
// Made from maintained upstream data, downloaded on every run (only what changed) by lib/sources.ts:
//   - WoW Forever's own client tables (wago.tools, newest Forever build, hotfixes applied): every item that exists in
//     Forever, its name in every language, quality, vendor price, binding, icon; zones; what skill each node needs.
//   - Forever Drop Tables (CC BY-SA 4.0): loot players recorded in Forever: kills, looted corpses, every item and its
//     stack size, coin, skinning. This is what makes the rates Forever's own.
//   - QuestieDB's Forever data: NPC levels, rank, spawns and faction, and which NPCs and objects drop each item.
//   - NorgannonDB (QuestieDB plus its players' recordings): spawn points for NPCs QuestieDB has none for (every mob of
//     Forever's new zones), and respawn timers where 1.12 has none.
//   - AllTheThings' Forever database (lib/att.ts): Forever-only mobs, their drop lists and where they are, and the
//     items that were never put in the game.
//   - The Blizzard API: names of mobs and items so new that no other source has them.
//   - source/classic.json.gz (CMaNGOS 1.12, see extract-classic.ts): the full theoretical pool of every mob, world
//     drops included, so rare items nobody has looted in Forever yet still show; fishing; node rates; stack sizes.
//
// The merge: a mob's pool is every item from any of those that still exists in Forever's client. Rates come from the
// Forever recordings, pulled toward the 1.12 rate while there are too few corpses to tell (the 1.12 rate weighs as
// much as the corpses it takes to expect 3 drops), so each rate settles on what Forever really drops.
//
// When no input changed since the last build it exits early. Usage: node src/pipeline/build-loot.ts [--force]
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { WowheadTable, Category, Items, Kind, MobRow, PoolChunk, PoolEntry, Quality, Source, Sources as ItemSources, Version } from '../shared/types.d.ts';
import { attDungeon, attDungeonNames, loadAtt } from './lib/att.ts';
import { fetchBlizzard, fetchToken, localizedNameSchema } from './blizzard.ts';
import { CLASSIC_FILE, dpsByLevel, loadClassic, type LootTable } from './lib/classic.ts';
import { FOREVER_NODES, WH, gathersOf } from './lib/gathers.ts';
import { LANGS, type Lang, Sources } from './lib/sources.ts';
import { OUT as DATA, STATE, logger, readJson, round, surprise, writeJson } from './lib/util.ts';

const OUT = path.join(DATA, 'loot');
/** Raise it when a change here, in lib/sources.ts or in lib/att.ts gives other tables: they are then built again. */
const LOOT_VERSION = 1;
const POOL_CHUNKS = 64;
const MIN_RECORDERS = 4; // players who recorded a mob, to place it by who they are
const PRIOR = 10; // the 1.12 rate weighs at least as much as this many looted Forever corpses
// What players report where no source has it: the 1.12 tables don't know Forever's new mobs, and NorgannonDB's
// recorded positions of one mob that walks about read as several spawns. How many there are, and the respawn.
const REPORTED: Record<number, { spawns: number; respawn: number }> = {
  249225: { spawns: 1, respawn: 480 }, // Ghostfang Alpha (Mount Hyjal): one, back 8 minutes after it dies
};
const CONFLICT = 12; // surprise() above this: about 1 in 160,000 or less that the 1.12 rate explains Forever's counts
const force = process.argv.includes('--force');
const log = logger('loot');
const sig = (v: number, n = 3): number => (v === 0 ? 0 : +v.toPrecision(n));

/* ---------- inputs ---------- */
const src = new Sources(path.join(STATE, 'src'));
const D = await src.dropTables();
const Q = await src.questie();
const N = await src.norgannon(); // fetched with the rest: the sources' fingerprint is taken after
const W = await src.wago();
const A = loadAtt(path.join(STATE, 'src'));
src.hash.update(JSON.stringify({ att: A.commit }));
src.hash.update(fs.readFileSync(CLASSIC_FILE));
// Wowhead's counts for the mobs our recorders have too few kills of (wowhead.ts).
src.hash.update(JSON.stringify(WH));
const C = loadClassic();
const typicalDps = dpsByLevel(C);
const DT = D.mobs;

/* ---------- mobs and items new in Forever: names from the Blizzard API (cached in state/) ---------- */
type Miss = { miss: number };
type CreatureNames = Partial<Record<'en' | Lang, string>>;
interface ApiItem { n: CreatureNames; q: number; s: number; b: 0 | 1; r: number; c: number | null; sc: number | null }
const RETRY = 3 * 86400;
const isMiss = (v: unknown): v is Miss => typeof v === 'object' && v !== null && 'miss' in v;
function cache<T>(file: string): Record<string, T | Miss> {
  const o = readJson<Record<string, T | Miss>>(file, {});
  const now = Date.now() / 1000;
  for (const [k, v] of Object.entries(o)) if (!v || (isMiss(v) && now - v.miss > RETRY)) delete o[k];
  return o;
}
const creatureFile = path.join(STATE, 'creatures.json');
const itemFile = path.join(STATE, 'items-api.json');
const creatures = cache<CreatureNames>(creatureFile);
const apiItems = cache<ApiItem>(itemFile);
const creatureName = (id: number): CreatureNames | null => {
  const v = creatures[id];
  return v && !isMiss(v) ? v : null;
};
const apiItem = (id: number): ApiItem | null => {
  const v = apiItems[id];
  return v && !isMiss(v) ? v : null;
};

const sparse = new Map(W.ItemSparse.map((r) => [+(r.ID ?? 0), r]));
const itemRow = new Map(W.Item.map((r) => [+(r.ID ?? 0), r]));
// An item's icon: its own, else (most of Forever's new gear) the one of how it looks when worn, its usual look first.
const lookIcon = new Map(W.ItemAppearance.map((r) => [r.ID, r.DefaultIconFileDataID]));
const lookOf = new Map<number, string | undefined>();
for (const r of W.ItemModifiedAppearance) if (r.ItemAppearanceModifierID === '0' || !lookOf.has(+(r.ItemID ?? 0))) lookOf.set(+(r.ItemID ?? 0), lookIcon.get(r.ItemAppearanceID));
const iconOf = (id: number): string | null => [itemRow.get(id)?.IconFileDataID, lookOf.get(id)].find((k) => k && k !== '0') ?? null;
{
  const recordedItems = new Set<string>();
  for (const m of Object.values(DT)) {
    for (const b of Object.values(m.buckets ?? {})) for (const i of Object.keys(b.items ?? {})) recordedItems.add(i);
    for (const i of Object.keys(m.skins?.items ?? {})) recordedItems.add(i);
  }
  const unknownItems = [...recordedItems].filter((i) => !sparse.has(+i) && !C.items[i] && !(i in apiItems));
  const unknownMobs = Object.keys(DT).filter((id) => !Q.npc.has(+id) && !(id in creatures));
  await blizzardLookups(unknownMobs, unknownItems);
}
src.hash.update(JSON.stringify(creatures)).update(JSON.stringify(apiItems));
src.hash.update(`loot ${LOOT_VERSION}`);

const hash = src.digest();
const versionFile = path.join(OUT, 'version.json');
if (!force && readJson<Version | null>(versionFile, null)?.hash === hash) {
  log(`inputs unchanged (${hash}), nothing to do`);
  process.exit(0);
}
log(`Forever build ${W.build}, ${Q.npc.size} Questie NPCs, ${Object.keys(DT).length} recorded mobs (${D.submissions} submissions)`);

async function blizzardLookups(mobIds: string[], itemIds: string[]): Promise<void> {
  if (!mobIds.length && !itemIds.length) return;
  let tok: string;
  try {
    tok = await fetchToken();
  } catch (e) {
    log(`Blizzard API unavailable (${e instanceof Error ? e.message : e}): ${mobIds.length} new mobs and ${itemIds.length} new items wait for the next run`);
    return;
  }
  const names = (n: z.output<typeof localizedNameSchema> = {}): CreatureNames => ({
    en: n.en_US, de: n.de_DE, es: n.es_ES, fr: n.fr_FR, pt: n.pt_BR, ru: n.ru_RU, ko: n.ko_KR, zh: n.zh_CN, tw: n.zh_TW,
  });
  // Forever's static namespace lags behind the game: items it doesn't have yet are often shared with Classic Era.
  const get = async <T>(kind: string, id: string, schema: z.ZodType<T>): Promise<T | Miss> => {
    for (const ns of ['static-forever-us', 'static-classic1x-us']) {
      const r = await fetchBlizzard(tok, { region: 'us', path: `/data/wow/${kind}/${id}`, namespace: ns }, schema);
      if (r) return r.body;
    }
    return { miss: Math.floor(Date.now() / 1000) }; // not found: try again in a few days
  };
  const creatureSchema = z.object({ name: localizedNameSchema.optional() });
  const itemSchema = z.object({
    name: localizedNameSchema.optional(), quality: z.object({ type: z.string().optional() }).optional(), sell_price: z.number().optional(), required_level: z.number().optional(),
    preview_item: z.object({ binding: z.object({ type: z.string().optional() }).optional() }).optional(),
    item_class: z.object({ id: z.number().optional() }).optional(), item_subclass: z.object({ id: z.number().optional() }).optional(),
  });
  let budget = 600, mobs = 0, items = 0;
  for (const id of mobIds) {
    if (budget-- <= 0) break;
    try {
      const j = await get('creature', id, creatureSchema);
      creatures[id] = isMiss(j) ? j : names(j.name);
      mobs++;
    } catch { /* try again next run */ }
  }
  for (const id of itemIds) {
    if (budget-- <= 0) break;
    try {
      const j = await get('item', id, itemSchema);
      apiItems[id] = isMiss(j) ? j : {
        n: names(j.name), q: ['POOR', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'ARTIFACT', 'HEIRLOOM'].indexOf(j.quality?.type ?? ''),
        s: j.sell_price ?? 0, b: j.preview_item?.binding?.type === 'ON_ACQUIRE' ? 1 : 0, r: j.required_level ?? 0,
        c: j.item_class?.id ?? null, sc: j.item_subclass?.id ?? null,
      };
      items++;
    } catch { /* try again next run */ }
  }
  writeJson(creatureFile, creatures);
  writeJson(itemFile, apiItems);
  log(`Blizzard API: looked up ${mobs} new mobs and ${items} new items`);
}

/* ---------- client tables ---------- */
interface Area { name: string; map: number; parent: number }
const area = new Map<number, Area>(W.AreaTable.map((r) => [+(r.ID ?? 0), { name: r.AreaName_lang ?? '', map: +(r.ContinentID ?? 0), parent: +(r.ParentAreaID ?? 0) }]));
const uimap = new Map(W.UiMap.map((r) => [+(r.ID ?? 0), { name: r.Name_lang ?? '', type: +(r.Type ?? 0) }]));
const lockSkill = new Map<number, ['h' | 'o', number]>(); // lock id -> [herbalism | mining, skill]
for (const r of W.Lock)
  for (let j = 0; j < 8; j++) {
    const idx = r[`_Index_${j}`];
    if (r[`Type_${j}`] === '2' && (idx === '2' || idx === '3')) {
      lockSkill.set(+(r.ID ?? 0), [idx === '2' ? 'h' : 'o', +(r[`Skill_${j}`] ?? 0)]);
      break;
    }
  }
// Forever's client lists every item in Item; ItemSparse (names, prices) only has part of them, the rest come from the
// server, so names and prices fall back to 1.12 data and then the Blizzard API.
// AllTheThings marks items that are in the client but were never put in the game (the beta event's epics and such).
const exists = (id: number): boolean => (itemRow.has(id) || sparse.has(id)) && !A.nyi[id];
/** [name, quality, sellPrice, bindsOnPickup, requiredLevel] or null. */
function itemInfo(id: number): [string, number, number, boolean, number] | null {
  const r = sparse.get(id);
  if (r?.Display_lang) return [r.Display_lang, +(r.OverallQualityID ?? 1), +(r.SellPrice ?? 0) || 0, r.Bonding === '1', +(r.RequiredLevel ?? 0) || 0];
  const c = C.items[id];
  if (c) return [c[6], c[4], c[0], c[1] === 1, Q.item.get(id)?.requiredLevel ?? 0];
  const a = apiItem(id);
  if (a?.n.en) return [a.n.en, Math.max(0, a.q), a.s, !!a.b, a.r];
  return null;
}

/* ---------- places ---------- */
const INSTANCE_MAPS: Record<number, string> = {
  30: 'Alterac Valley', 33: 'Shadowfang Keep', 34: 'The Stockade', 36: 'The Deadmines', 43: 'Wailing Caverns',
  47: 'Razorfen Kraul', 48: 'Blackfathom Deeps', 70: 'Uldaman', 90: 'Gnomeregan', 109: 'Sunken Temple',
  129: 'Razorfen Downs', 189: 'Scarlet Monastery', 209: "Zul'Farrak", 229: 'Blackrock Spire', 230: 'Blackrock Depths',
  249: "Onyxia's Lair", 289: 'Scholomance', 309: "Zul'Gurub", 329: 'Stratholme', 349: 'Maraudon', 369: 'Deeprun Tram',
  389: 'Ragefire Chasm', 409: 'Molten Core', 429: 'Dire Maul', 449: "Champions' Hall", 450: 'Hall of Legends',
  469: 'Blackwing Lair', 489: 'Warsong Gulch', 509: "Ruins of Ahn'Qiraj", 529: 'Arathi Basin', 531: "Temple of Ahn'Qiraj",
  533: 'Naxxramas',
};
const DUNGEONS = new Set(['Blackrock Spire', 'Blackrock Depths', 'Stratholme', 'Scholomance', 'Dire Maul']);
// Hyjal Summit and Barrow Deeps: Forever's new raids (AllTheThings marks them so).
const RAIDS = new Set(['Molten Core', 'Blackwing Lair', "Onyxia's Lair", "Zul'Gurub", "Ruins of Ahn'Qiraj", "Temple of Ahn'Qiraj", 'Naxxramas', 'Hyjal Summit', 'Barrow Deeps']);
const BGS = new Set(['Alterac Valley', 'Warsong Gulch', 'Arathi Basin']);
const TOWNS = new Set(['Stormwind City', 'Orgrimmar', 'Ironforge', 'Thunder Bluff', 'Darnassus', 'Undercity', 'Deeprun Tram', "Champions' Hall", 'Hall of Legends']);
const INSTANCE_NAMES = new Set(Object.values(INSTANCE_MAPS));
// Two instances whose zone sits on the outdoor continent in the client's area table
const INSTANCE_AREAS: Record<string, string> = { "The Temple of Atal'Hakkar": 'Sunken Temple', 'Blackrock Spire': 'Blackrock Spire' };
const kindOf = (name: string, inside: boolean): Kind => (BGS.has(name) ? 'b' : TOWNS.has(name) ? 't' : RAIDS.has(name) ? 'r' : inside ? 'd' : 'w');
/** The zone an area belongs to (walks up from subzones). */
function zoneOf(id: number): Area | undefined {
  let a = area.get(id), guard = 0;
  while (a?.parent && area.get(a.parent) && guard++ < 5) a = area.get(a.parent);
  return a;
}
const countPoints = (spawns: Record<string, number[][]> | undefined): number => Object.values(spawns ?? {}).reduce((s, l) => s + l.length, 0);
// NorgannonDB fills QuestieDB's gaps: an NPC QuestieDB has no spawn points for (every mob of Forever's new zones) takes
// NorgannonDB's spawn points, zone, levels, rank and faction; its respawn timers fill in where 1.12 has none.
const inQuestie = new Set(Q.npc.keys());
const norgRespawn = new Map<number, number>();
let filled = 0;
for (const [id, x] of N) {
  if (x.respawn > 0) norgRespawn.set(id, x.respawn);
  const q = Q.npc.get(id);
  if (countPoints(q?.spawns) || !countPoints(x.spawns)) continue;
  Q.npc.set(id, { name: q?.name || x.name, minLevel: q?.minLevel || x.minLevel, maxLevel: q?.maxLevel || x.maxLevel, rank: q?.rank || x.rank, spawns: x.spawns, zone: q?.zone || x.zone, friendlyTo: q?.friendlyTo ?? x.friendlyTo, subName: q?.subName ?? '', hp: q?.hp ?? 0, faction: q?.faction || x.faction });
  filled++;
}
log(`NorgannonDB: spawn points for ${filled} NPCs QuestieDB has none for`);

// Summoned by a script, so no source has a spawn for them. A fixed list: these are 1.12 content and don't move.
const SCRIPTED: Record<string, number[]> = {
  'Molten Core': [11502, 11663, 11664], 'Blackwing Lair': [11583], Naxxramas: [15989], "Onyxia's Lair": [12739],
  "Zul'Gurub": [14988, 15068, 15082, 15083, 15084, 15085, 15114], 'Alterac Valley': [13256, 13419],
  Silithus: [14435, 15740, 15741, 15742, 15215, 15286], 'Emerald Dragon portals': [14887, 14888, 14889, 14890],
};
const scriptedPlace = new Map(Object.entries(SCRIPTED).flatMap(([place, ids]) => ids.map((id): [number, string] => [id, place])));
const AV_UNIT = /^(Frostwolf|Stormpike|Winterax|Dun Baldar|Iceblood|Tower Point|Icewing|Stonehearth|East Frostwolf|West Frostwolf|Seasoned|Veteran|Champion) |Commando$|Reaver$|Korrak|Warmaster Garrick|Master Engineer Zinfizzlex/;

// Forever's own instances, by AllTheThings' names. The client gives each a zone of its own on a map of its own (any but
// the two continents), sometimes under a slightly different name ("The Hall of Thanes").
const bareName = (s: string): string => s.replace(/^The /, '').toLowerCase();
const attInstances = new Map(Object.values(A.npc).flatMap((n) => (n?.[2] ? [[bareName(n[2]), n[2]] as const] : [])));
// Their bosses, by AllTheThings' encounters: always inside, even where the client reports the instance's positions on the
// outdoor map around it (City of Dalaran's on Alterac Mountains). Those outdoor zones, per dungeon, for its trash.
const bossPlace = new Map<number, string>(), outdoorMaps = new Map<string, Set<string>>();
for (const place of attInstances.values()) {
  if (INSTANCE_NAMES.has(place) || Object.values(INSTANCE_AREAS).includes(place) || /^(Deadmines|The Temple of Atal'hakkar)$/.test(place)) continue; // 1.12's
  for (const id of attDungeon(path.join(STATE, 'src'), place).bosses) {
    bossPlace.set(id, place);
    for (const z of Object.keys(Q.npc.get(id)?.spawns ?? {})) { const a = zoneOf(+z); if (a && a.map <= 1) (outdoorMaps.get(place) ?? outdoorMaps.set(place, new Set()).get(place)!).add(a.name); }
  }
}
/** Where a creature lives: [place name, kind]. */
function placeOf(id: number): [string, Kind] {
  // The fixed list first: a summoned boss's spawn data can point elsewhere (Gahz'ranka, fished up in Zul'Gurub, under Zul'Farrak).
  const fixed = scriptedPlace.get(id);
  if (fixed) return [fixed, INSTANCE_NAMES.has(fixed) ? kindOf(fixed, true) : 'w'];
  const boss = bossPlace.get(id);
  if (boss) return [boss, kindOf(boss, true)];
  const q = Q.npc.get(id);
  const zones = Object.entries(q?.spawns ?? {}).sort((a, b) => b[1].length - a[1].length).map(([z]) => +z);
  if (q?.zone) zones.push(q.zone);
  for (const z of zones) {
    const a = zoneOf(z);
    if (!a?.name) continue;
    const inst = INSTANCE_MAPS[a.map];
    if (inst) return [inst, kindOf(inst, true)];
    const alias = INSTANCE_AREAS[a.name] ?? (INSTANCE_NAMES.has(a.name) ? a.name : null);
    if (alias) return [alias, kindOf(alias, true)];
    const own = a.map > 1 ? attInstances.get(bareName(a.name)) : undefined;
    if (own) return [own, kindOf(own, true)];
    return [a.name, kindOf(a.name, false)];
  }
  const cm = C.creatures[id]?.map;
  const cinst = cm !== undefined ? INSTANCE_MAPS[cm] : undefined;
  if (cinst) return [cinst, kindOf(cinst, true)];
  const att = A.npc[id];
  if (att?.[2]) return [att[2], kindOf(att[2], true)];
  const scripted = scriptedPlace.get(id) ?? (AV_UNIT.test(q?.name ?? '') && q?.zone === 0 ? 'Alterac Valley' : null);
  if (scripted) return [scripted, INSTANCE_NAMES.has(scripted) ? kindOf(scripted, true) : 'w'];
  const maps = [...Object.entries(DT[id]?.maps ?? {}), ...Object.entries(att?.[1] ?? {})].sort((a, b) => b[1] - a[1]);
  for (const [m] of maps) {
    const u = uimap.get(+m);
    if (u && u.type >= 3) return [u.name, kindOf(u.name, false)];
  }
  return ['Unknown location', 'u'];
}

/* ---------- items ---------- */
const QL: Quality[] = ['P', 'C', 'U', 'R', 'E', 'L', 'A', 'H'];
const crafted = new Set(C.crafted);
const vendorUnlimited = new Set(C.vendor);
const CATS: Category[] = ([
  ['herb', 'Herbs', true], ['ore', 'Ore & Stone', true], ['cloth', 'Cloth', true], ['leather', 'Leather', true],
  ['elemental', 'Elemental', true], ['enchanting', 'Enchanting', true], ['meat', 'Meat & Cooking', true],
  ['gems', 'Gems & Mats', true], ['quest', 'Quest Items', true], ['drops', 'Reagents & Misc', true],
  ['crafted', 'Crafted Goods', false], ['flask', 'Flasks & Elixirs', false], ['potion', 'Potions', false],
  ['food', 'Food & Drink', false], ['engineering', 'Engineering', false], ['weapon', 'Weapons', false],
  ['armor', 'Armor', false], ['recipe', 'Recipes & Patterns', false], ['container', 'Bags', false],
  ['junk', 'Junk (grey)', false], ['other', 'Other', false],
] as const).map(([key, label, farm]) => ({ key, label, farm }));

function classOf(id: number): [number | null, number | null] {
  const r = itemRow.get(id);
  if (r) return [+(r.ClassID ?? 0), +(r.SubclassID ?? 0)];
  const c = C.items[id];
  if (c) return [c[2], c[3]];
  const a = apiItem(id);
  return a ? [a.c, a.sc] : [null, null];
}
const TRADE_GOODS: Record<number, string> = { 5: 'cloth', 6: 'leather', 7: 'ore', 8: 'meat', 9: 'herb', 10: 'elemental', 11: 'gems', 12: 'enchanting' };
function category(id: number, name: string, quality: number): string {
  const [cls, sub] = classOf(id);
  const made = isMade(id);
  if (cls === 0) return sub === 1 ? 'potion' : sub === 2 || sub === 3 ? 'flask' : sub === 5 ? 'food' : made ? 'crafted' : 'other';
  if (cls === 7) {
    if (sub === 1 || sub === 2 || sub === 3) return 'engineering';
    if (made) return 'crafted';
    return TRADE_GOODS[sub ?? -1] ?? byName(name);
  }
  if (cls === 12) return 'quest';
  if (cls === 2) return 'weapon';
  if (cls === 4) return quality === 0 ? 'junk' : 'armor';
  if (cls === 9) return 'recipe';
  if (cls === 1) return 'container';
  if (cls === 15 || cls === 5) return quality === 0 ? 'junk' : 'drops';
  return quality === 0 ? 'junk' : 'other';
}
function byName(n: string): string {
  if (/cloth$/i.test(n)) return 'cloth';
  if (/leather|hide|scale/i.test(n)) return 'leather';
  if (/ ore$|stone$/i.test(n)) return 'ore';
  if (/dust$|essence$|shard$|crystal$/i.test(n)) return 'enchanting';
  if (/^(elemental|essence of|heart of|core of|breath of|globe of)/i.test(n)) return 'elemental';
  return 'drops';
}
/** Most units of an item one drop can be (its stack size in Forever's client, else 1.12). */
const stackSize = (id: number): number => Math.max(1, +(sparse.get(id)?.Stackable ?? 0) || C.items[id]?.[5] || 1);
/** Drops only for players on a quest: as the 1.12 loot table says when it has the drop (a quest-class item can drop
 *  for everyone, like Winterfall E'ko); else a quest item in Forever's client (Drop Tables' list, or the item class). */
const isQuestItem = (id: number, classic: LootTable[string] | undefined): boolean =>
  classic !== undefined ? classic[2] === 1 : D.questItems.has(id) || classOf(id)[0] === 12;

const isLeather = (id: number): boolean => classOf(id)[0] === 7 && classOf(id)[1] === 6;
/** Drops Wowhead's counts can't speak for, so only the corpses our own recorders opened count: a quest's (they
 *  drop only for players on it), E'ko (only for players carrying the Cache of Mau'ari) and leather, as Wowhead files skins
 *  taken off the corpse under drops (20% Thick Leather on Nightmare Whelps, none on the 214 our recorders opened). Leather
 *  1.12 has as a plain drop of a mob with no skin is one. */
const ownOnly = (npc: number, item: number): boolean => {
  const mob = C.creatures[npc], row = mob?.loot?.[item];
  return isQuestItem(item, row) || (item >= 12430 && item <= 12436) || (isLeather(item) && (!row || !!mob?.skin));
};

/* ---------- count per drop (1.12 stack sizes, for items Forever recordings haven't sized yet) ---------- */
const itemRatio = new Map<number, number>();
{
  const acc = new Map<number, [number, number]>();
  for (const c of Object.values(C.creatures))
    for (const [i, [p, n]] of Object.entries(c.loot ?? {})) {
      if (p <= 0) continue;
      const a = acc.get(+i) ?? [0, 0];
      a[0] += n;
      a[1] += p;
      acc.set(+i, a);
    }
  for (const [i, [n, p]] of acc) itemRatio.set(i, n / p);
}

/* ---------- Forever recordings, per mob ---------- */
interface Recorded {
  kills: number;
  lootable: number;
  opened: number;
  own: number; // of those opened, by our own recorders (the rest are Wowhead's)
  items: Map<number, { drops: number; qty: number }>;
  copper: number;
  moneyDrops: number;
  coinOpened: number;
  lootShare: number;
}
/** How many of an item a drop usually is, for Wowhead's counts of drops without stack sizes: over all recorded ones
 *  (five or more), else 1.12's. */
const usualStack = new Map<string, number>();
{
  const acc = new Map<string, [number, number]>();
  for (const m of Object.values(DT)) for (const b of Object.values(m.buckets ?? {})) for (const [i, x] of Object.entries(b.items ?? {})) {
    const a = acc.get(i) ?? [0, 0];
    a[0] += x.qty ?? x.drops ?? 0;
    a[1] += x.drops ?? 0;
    acc.set(i, a);
  }
  for (const [i, [qty, drops]] of acc) if (drops >= 5) usualStack.set(i, qty / drops);
}
const COIN_SHARE = 0.73; // of corpses that carry coin at all (over 41 mobs with 15 or more coin drops recorded)
// Kills that leave a corpse to loot, normal mobs and the rest (over all recorded kills), until a mob has kills of its own:
// one or two without a corpse don't mean it never leaves one. Weighs as much as SHARE_KILLS kills.
const LOOT_SHARE = [0.85, 0.98] as const;
const SHARE_KILLS = 5;
/** Sums a recorded mob's buckets (by group size): kills, lootable and opened corpses, per-item drops and quantity,
 *  coin; and the corpses Wowhead has recorded, where source/wowhead.json has the mob. */
function recorded(id: number): Recorded | null {
  const m = DT[id], w = WH[`npc:${id}`];
  if (!m && !w) return null;
  const r: Recorded = { kills: 0, lootable: 0, opened: 0, own: 0, items: new Map(), copper: 0, moneyDrops: 0, coinOpened: 0, lootShare: 1 };
  for (const [size, b] of Object.entries(m?.buckets ?? {})) {
    r.kills += b.kills ?? 0;
    r.lootable += b.lootable ?? 0;
    r.opened += b.opened ?? 0;
    for (const [item, x] of Object.entries(b.items ?? {})) {
      const a = r.items.get(+item) ?? { drops: 0, qty: 0 };
      a.drops += x.drops ?? 0;
      a.qty += x.qty ?? x.drops ?? 0;
      r.items.set(+item, a);
    }
    // The coin recorded is the whole corpse's, in a party too: the same mob gives about the same solo and in a group of
    // five (0.9 times, over 107 mobs with 15 or more corpses of each). Raids are left out: too few recorded to tell.
    if (b.money && +size <= 5) {
      r.copper += b.money.copper ?? 0;
      r.moneyDrops += b.money.drops ?? 0;
      r.coinOpened += b.opened ?? 0;
    }
  }
  const typical = LOOT_SHARE[(Q.npc.get(id)?.rank || C.creatures[id]?.rank || w?.rank) ? 1 : 0];
  r.lootShare = (Math.min(r.lootable, r.kills) + SHARE_KILLS * typical) / (r.kills + SHARE_KILLS);
  r.own = r.opened;
  if (w?.drops) {
    r.opened += w.drops.of;
    for (const [i, [n, listed]] of Object.entries(w.drops.items)) {
      const stack = listed ?? usualStack.get(i) ?? itemRatio.get(+i) ?? 1;
      if (ownOnly(id, +i)) continue;
      const a = r.items.get(+i) ?? { drops: 0, qty: 0 };
      a.drops += n;
      a.qty += n * stack;
      r.items.set(+i, a);
    }
  }
  // Its coin is the average of the corpses that had any (it agrees with ours within 3%).
  if (w?.coin && r.coinOpened < 10) { r.copper = w.coin * COIN_SHARE * 100; r.moneyDrops = r.coinOpened = 100; }
  return r;
}

/* ---------- pools ---------- */
const JUNK_NPC = /\(Only GM|\[DNT\]|\[UNUSED\]|\bUNUSED\b|zzOLD|DEPRECATED|\[PH\]|\bTrigger\b|\bDummy\b|\bTEST\b|Waypoint|Spawn Point/i;
const listedDrops = new Map<number, Set<number>>(); // npc -> items: drop lists without rates, from QuestieDB and AllTheThings
const listDrop = (npc: number, item: number): void => {
  let s = listedDrops.get(npc);
  if (!s) listedDrops.set(npc, (s = new Set()));
  s.add(item);
};
for (const [item, row] of Q.item) if (exists(item)) for (const npc of row.npcDrops) listDrop(npc, item);
for (const [item, npcs] of Object.entries(A.drop)) if (exists(+item)) for (const npc of npcs) listDrop(npc, +item);
for (const [k, w] of Object.entries(WH)) if (k.startsWith('npc:')) for (const item of Object.keys(w.drops?.items ?? {})) if (exists(+item) && !(isLeather(+item) && ownOnly(+k.slice(4), +item))) listDrop(+k.slice(4), +item);
const npcIds = new Set([...Object.keys(C.creatures).map(Number), ...Object.keys(DT).map(Number), ...listedDrops.keys()]);

// An item's usual drop rate per looted corpse over every recorded mob that dropped it, pulled toward 1% until it
// rests on a fair number of corpses (an item seen twice on 3 corpses isn't a 67% drop).
const typicalRate = new Map<number, number>();
{
  const acc = new Map<number, [number, number]>();
  for (const id of new Set([...Object.keys(DT), ...Object.keys(WH).filter((k) => k.startsWith('npc:')).map((k) => k.slice(4))])) {
    const r = recorded(+id);
    if (!r?.opened) continue;
    for (const [item, x] of r.items) {
      const a = acc.get(item) ?? [0, 0];
      a[0] += x.drops;
      a[1] += ownOnly(+id, item) ? r.own : r.opened;
      acc.set(item, a);
    }
  }
  for (const [item, [d, o]] of acc) typicalRate.set(item, Math.min(1, (d + 0.2) / (o + 20)));
}

let measuredPairs = 0;
const pools = new Map<number, PoolEntry[]>();
const skins = new Map<number, PoolEntry[]>();
const recs = new Map<number, Recorded>();
for (const npc of npcIds) {
  const cl = C.creatures[npc];
  const rec = recorded(npc);
  if (rec) recs.set(npc, rec);
  const items = new Set([...Object.keys(cl?.loot ?? {}).map(Number), ...(rec?.items.keys() ?? []), ...(listedDrops.get(npc) ?? [])]);
  const list: PoolEntry[] = [];
  for (const item of items) {
    if (!exists(item)) continue; // not in Forever's client: gone from the game
    const c = cl?.loot?.[item];
    const seen = rec?.items.get(item);
    let flags = 0, pct: number, units: number;
    if (isQuestItem(item, c) && !seen) flags |= 1;
    // Drop Tables' recorder skips the quest-class items on its list, so no corpse shows one: their rate is 1.12's.
    const unrecorded = D.questItems.has(item) && !seen;
    const opened = !rec ? 0 : ownOnly(npc, item) ? rec.own : rec.opened;
    if (rec && opened > 0 && !(flags & 1) && !unrecorded && (seen || c)) {
      // Forever recordings, pulled toward the 1.12 rate while they're few. The 1.12 rate weighs as much as enough
      // corpses to expect 3 drops (at least PRIOR corpses): a common item's rate soon follows Forever's counts, while
      // a 0.01% world drop isn't written off because a few hundred corpses didn't have one. Items with no 1.12 rate
      // for this mob (new mobs, new drops) lean on the item's usual Forever rate instead, worth enough corpses to expect
      // one drop (at least 5): an epic seen once on 300 corpses isn't a 0.3% drop. (Fits our recorders' counts best.)
      // When Forever's counts rule that rate out (Hillsbrad Farmers drop Pitchforks at 12%, not 1.12's 0.16%),
      // it only weighs PRIOR corpses (5 for the usual rate).
      const prior = c ? Math.min(1, c[0] / rec.lootShare) : (typicalRate.get(item) ?? 0);
      const least = c ? PRIOR : 5;
      let k = prior > 0 ? Math.max(least, Math.min(1e6, (c ? 3 : 1) / prior)) : c ? 0 : least;
      if (surprise(seen?.drops ?? 0, opened, prior) > CONFLICT) k = Math.min(k, least);
      pct = rec.lootShare * (((seen?.drops ?? 0) + k * prior) / (opened + k)) * 100;
      if (opened >= 10) { flags |= 8; measuredPairs++; }
      if (c && !seen && opened * prior >= 3) flags |= 16;
      if (!c && opened < 10) flags |= 32; // rough: few corpses and nothing to compare with
    } else if (c) pct = c[0] * 100;
    else { pct = 0; flags |= 2; }
    if (seen && seen.drops >= 1) units = seen.qty / seen.drops;
    else if (c && c[0] > 0) units = c[1] / c[0];
    else units = itemRatio.get(item) ?? 1;
    units = Math.min(units, stackSize(item));
    list.push([item, sig(pct), sig((pct / 100) * units), flags]);
  }
  if (list.length) pools.set(npc, list);

  // Skinning: Forever recordings once 10+ corpses were skinned, else the 1.12 skinning table.
  const own = DT[npc]?.skins, more = WH[`npc:${npc}`]?.skin;
  const sk = more ? { skinned: more.of + (own?.skinned ?? 0), items: Object.fromEntries([...new Set([...Object.keys(more.items), ...Object.keys(own?.items ?? {})])].map((i) => {
    const [n, stack = usualStack.get(i) ?? 1] = more.items[i] ?? [0], o = own?.items?.[i];
    return [i, { drops: n + (o?.drops ?? 0), qty: n * stack + (o?.qty ?? o?.drops ?? 0) }];
  })) } : own;
  const skinned = sk?.skinned ?? 0;
  if (sk && (skinned >= 10 || (skinned && !cl?.skin))) {
    skins.set(npc, Object.entries(sk.items ?? {}).filter(([i]) => exists(+i))
      .map(([i, x]): PoolEntry => [+i, sig((x.drops / skinned) * 100), sig((x.qty ?? x.drops) / skinned), 4]));
  } else if (cl?.skin) {
    skins.set(npc, Object.entries(cl.skin).filter(([i]) => exists(+i)).map(([i, [p, n]]): PoolEntry => [+i, sig(p * 100), sig(n), 0]));
  }
}

/* ---------- mobs ---------- */
const attNames = attDungeonNames(path.join(STATE, 'src'));
const npcName = (id: number): string | null => Q.npc.get(id)?.name || creatureName(id)?.en || DT[id]?.name || A.npc[id]?.[0] || N.get(id)?.name || attNames.get(id) || WH[`npc:${id}`]?.name.replace(/ <.*>$/, '') || null;
const mobs: MobRow[] = [];
for (const [npc, list] of pools) {
  // No name anywhere (Drop Tables recorded it by number only): kept for now if enough players recorded it to place it.
  const name = npcName(npc) ?? (Object.keys(DT[npc]?.from ?? {}).length >= MIN_RECORDERS ? '' : null);
  const q = Q.npc.get(npc);
  if (name === null || JUNK_NPC.test(name) || JUNK_NPC.test(q?.subName ?? '')) continue;
  list.sort((a, b) => b[2] - a[2] || b[1] - a[1]);
  const [place, kind] = placeOf(npc);
  const cl = C.creatures[npc];
  const rec = recs.get(npc);
  const dt = DT[npc];
  let flags = 0;
  // Friendly to one faction only ("A" or "H": guards, town folk the other faction can attack). "AH" is neutral to
  // both (yellow beasts and the like): anyone can kill those, so they are not faction NPCs.
  if (q?.friendlyTo === 'A' || q?.friendlyTo === 'H') flags |= 1;
  if (cl?.event) flags |= 2; // only spawns during a world event
  if (!cl && !inQuestie.has(npc)) flags |= 4; // new in Forever
  if (skins.get(npc)?.length) flags |= 8;
  let coin = cl ? (cl.gold[0] + cl.gold[1]) / 2 : 0;
  if (rec && rec.moneyDrops > 0 && rec.coinOpened >= 10) {
    coin = (rec.copper / rec.coinOpened) * rec.lootShare;
    flags |= 16; // coin measured in Forever
  }
  const wh = WH[`npc:${npc}`];
  const minL = dt?.minLevel || q?.minLevel || wh?.lv?.[0] || 0;
  const maxL = dt?.maxLevel || q?.maxLevel || wh?.lv?.[1] || minL;
  if (maxL >= 63 || (q?.maxLevel ?? 0) >= 63) flags |= 32; // skull level
  const reported = REPORTED[npc];
  const spawns = reported?.spawns ?? Math.max(cl?.spawns ?? 0, countPoints(q?.spawns));
  // Respawn timers and pools come from 1.12 (else NorgannonDB's timer). When Forever has more spawn points than 1.12, the extra ones count too.
  const respawn = reported?.respawn ?? cl?.respawn ?? norgRespawn.get(npc) ?? 0;
  const rank = q?.rank || cl?.rank || (wh?.rank ?? 0);
  // Without 1.12 data every spawn point counts as up, except for a rare or boss: one at a time, wherever it appears.
  const live = reported ? reported.spawns : cl?.live ? round(cl.live * (cl.spawns > 0 && rank < 2 ? Math.max(1, spawns / cl.spawns) : 1), 2) : rank >= 2 ? 1 : spawns;
  const notable = list.filter((d) => d[1] >= 0.1 || d[3] & 1).slice(0, 60);
  mobs.push([npc, name, minL, maxL, rank, place, kind, spawns, Math.round(coin), rec?.opened ?? 0, flags, notable, list.length, respawn, live, cl?.hp ?? 0, cl?.gap ?? 0, cl?.dps ?? (maxL > 0 ? typicalDps(maxL, rank === 1 || rank === 2 || rank === 3) : 0)]);
}
// Bosses summoned by a script have no spawn anywhere (Ragnaros, Sapphiron...): place them in the instance whose
// mobs share most of their loot.
{
  const byItem = new Map<number, Map<string, [number, Kind]>>(); // item -> place -> [mobs, kind]
  for (const m of mobs) {
    if (m[6] !== 'd' && m[6] !== 'r') continue;
    for (const [item, pct] of pools.get(m[0]) ?? []) {
      if (pct < 0.5) continue;
      let places = byItem.get(item);
      if (!places) byItem.set(item, (places = new Map()));
      const v = places.get(m[5]) ?? [0, m[6]];
      v[0]++;
      places.set(m[5], v);
    }
  }
  let placed = 0;
  for (const m of mobs) {
    if (m[6] !== 'u') continue;
    const votes = new Map<string, [number, Kind]>();
    for (const [item, pct] of pools.get(m[0]) ?? []) {
      if (pct < 0.5) continue;
      for (const [place, [, kind]] of byItem.get(item) ?? []) votes.set(place, [(votes.get(place)?.[0] ?? 0) + 1, kind]);
    }
    const ranked = [...votes].sort((a, b) => b[1][0] - a[1][0]);
    const total = ranked.reduce((s, [, [n]]) => s + n, 0);
    const best = ranked[0];
    if (best && best[1][0] >= 3 && best[1][0] >= total * 0.6) {
      m[5] = best[0];
      m[6] = best[1][1];
      placed++;
    }
  }
  log(`placed ${placed} script-spawned mobs by their shared loot`);
}
// Mobs no source has a place for (much of the trash in Forever's new dungeons), some not even a name: Drop Tables says
// who recorded each. One recorded by nearly the same players as an instance's mobs is from that instance. Tried on the
// mobs whose dungeon is known, these limits placed 438 right and none wrong, and left the rest undecided. A mob with an
// outdoor place keeps it (many stand just outside an entrance), unless it's new in Forever and in a zone whose map the
// dungeon's own bosses are reported on.
{
  const who = (id: number): string[] => Object.keys(DT[id]?.from ?? {});
  const crews = new Map<string, { kind: Kind; mobs: number; seen: Map<string, number> }>();
  for (const m of mobs) {
    if ((m[6] !== 'd' && m[6] !== 'r') || !DT[m[0]]) continue;
    const c = crews.get(m[5]) ?? { kind: m[6], mobs: 0, seen: new Map<string, number>() };
    c.mobs++;
    for (const w of who(m[0])) c.seen.set(w, (c.seen.get(w) ?? 0) + 1);
    crews.set(m[5], c);
  }
  // An instance's players: those who recorded at least a quarter of its mobs.
  const regulars = [...crews].map(([place, c]) => ({ place, kind: c.kind, players: new Set([...c.seen].filter(([, n]) => n >= Math.max(1, c.mobs * 0.25)).map(([w]) => w)) }));
  let placed = 0;
  for (const m of mobs) {
    const outdoors = m[6] === 'w' && (m[10] & 4) !== 0;
    const by = m[6] === 'u' || outdoors ? who(m[0]) : [];
    if (by.length < MIN_RECORDERS) continue;
    const ranked = regulars.map((r) => { const both = by.filter((w) => r.players.has(w)).length; return { ...r, score: both / Math.max(1, by.length + r.players.size - both) }; }).sort((x, y) => y.score - x.score);
    const best = ranked[0];
    if (!best || best.score < 0.4 || best.score < 1.5 * (ranked[1]?.score ?? 0)) continue;
    if (outdoors && !outdoorMaps.get(best.place)?.has(m[5])) continue;
    m[5] = best.place;
    m[6] = best.kind;
    placed++;
  }
  // No name anywhere: shown as such in an instance (it's part of every run there), left out elsewhere.
  for (let i = mobs.length - 1; i >= 0; i--) {
    const m = mobs[i]!;
    if (m[1]) continue;
    if (m[6] === 'd' || m[6] === 'r') m[1] = 'Unnamed mob';
    else mobs.splice(i, 1);
  }
  log(`placed ${placed} mobs in the instance the same players recorded`);
}
// A dungeon with a level-63 boss is a raid (catches Forever's new raids).
const raidPlaces = new Set(mobs.filter((m) => m[6] === 'd' && m[4] === 3 && m[3] >= 63 && !DUNGEONS.has(m[5])).map((m) => m[5]));
for (const m of mobs) if (m[6] === 'd' && raidPlaces.has(m[5])) m[6] = 'r';
mobs.sort((a, b) => a[0] - b[0]);
log(`${mobs.length} mobs with loot (${mobs.filter((m) => m[10] & 4).length} new in Forever), ${mobs.reduce((s, m) => s + m[12], 0)} mob/item pairs, ${measuredPairs} with Forever-measured rates`);

/* ---------- item sources ---------- */
// item -> every source; rough (few-corpse) mob rates are remembered to rank them lower.
const sources = new Map<number, { s: Source; rough: boolean }[]>();
const addSrc = (item: number, s: Source, rough = false): void => {
  let l = sources.get(item);
  if (!l) sources.set(item, (l = []));
  l.push({ s, rough });
};
const notFarm = (m: MobRow): 0 | 1 => (m[4] >= 2 || m[10] & 35 || m[6] === 'r' || m[6] === 'b' || m[6] === 't' ? 1 : 0); // rare/boss, faction, event, skull, raid/bg/town
for (const m of mobs) {
  for (const [item, pct, per, f] of pools.get(m[0]) ?? []) if (pct > 0) addSrc(item, ['m', pct, per, notFarm(m), m[0]], !!(f & 32));
  for (const [item, pct, per] of skins.get(m[0]) ?? []) addSrc(item, ['s', pct, per, notFarm(m), m[0]]);
}
// Gathering nodes and fishing pools: QuestieDB's Forever objects, at the rates Wowhead's players recorded for the node (or
// the one with its name), else 1.12's.
const FISH_POOL = /school|floating|wreckage|oil spill|swarm|patch of elemental water|churning|debris/i;
const objZone = (o: number): string => {
  const zones = [...new Set(Object.keys(Q.obj.get(o)?.spawns ?? {}).map((z) => zoneOf(+z)?.name).filter((z): z is string => !!z))];
  return zones.length === 1 ? (zones[0] ?? '') : zones.length ? `${zones.length} zones` : '';
};
const objPairs = new Map<string, [number, number]>();
for (const [obj, o] of Object.entries(C.objects)) for (const item of Object.keys(o.loot)) objPairs.set(`${obj}:${item}`, [+obj, +item]);
for (const [item, row] of Q.item) for (const obj of row.objectDrops) objPairs.set(`${obj}:${item}`, [obj, item]);
const gathered = new Map<number, WowheadTable>(); // herb or ore node -> its recorded gathers
for (const obj of Object.keys(C.objects)) {
  const t = lockSkill.get(C.objects[obj]!.lock)?.[1] ? gathersOf(obj, Q.obj.get(+obj)?.name || C.objects[obj]!.name) : undefined;
  if (!t) continue;
  gathered.set(+obj, t);
  for (const [item, [n]] of Object.entries(t.items)) if (n / t.of >= 0.001) objPairs.set(`${obj}:${item}`, [+obj, +item]);
}
for (const [obj, item] of objPairs.values()) {
  if (!exists(item)) continue;
  const co = C.objects[obj];
  const name = Q.obj.get(obj)?.name || co?.name;
  if (!name) continue;
  const lock = co ? lockSkill.get(co.lock) : undefined;
  const kind = lock ? lock[0] : FISH_POOL.test(name) ? 'f' : null;
  const t = gathered.get(obj), seen = t?.items[item], cl = t && lock?.[0] === 'o' ? undefined : co?.loot[item]; // recorded ore veins don't give 1.12's other finds
  const [rate, units] = t && seen ? [seen[0] / t.of, (seen[0] / t.of) * (seen[1] ?? 1)] : cl ?? [0, 0];
  if (!kind || rate <= 0) continue;
  addSrc(item, [kind, sig(rate * 100), sig(units), 0, name, objZone(obj), lock ? lock[1] : 0]);
}
for (const [obj, [name, kind, skill]] of Object.entries(FOREVER_NODES)) {
  const t = WH[`object:${obj}`]?.drops;
  for (const [item, [n, each = 1]] of Object.entries(t?.items ?? {})) if (n / t!.of >= 0.001 && exists(+item)) addSrc(+item, [kind, sig((n / t!.of) * 100), sig((n / t!.of) * each), 0, name, 'Mount Hyjal', skill]);
}
// Open-water fishing per zone (1.12 tables: nobody records Forever fishing yet).
for (const [zone, loot] of Object.entries(C.fishing)) {
  const zn = area.get(+zone)?.name;
  if (!zn) continue;
  for (const [item, [p, n]] of Object.entries(loot)) if (p > 0 && exists(+item)) addSrc(+item, ['f', sig(p * 100), sig(n), 0, '', zn, 0]);
}

/* ---------- items.json ---------- */
/** Made by a profession, and no common mob, skinning, node or fishing spot gives it at 1%+. */
function isMade(id: number): boolean {
  return crafted.has(id) && !(sources.get(id) ?? []).some(({ s }) => !s[3] && s[1] >= 1);
}
const items: Items = {};
const allItemIds = new Set([...sparse.keys(), ...Object.keys(C.items).map(Number).filter(exists), ...Object.keys(apiItems).map(Number)]);
for (const id of [...allItemIds].sort((a, b) => a - b)) {
  const info = itemInfo(id);
  if (!info) continue;
  const cl = C.items[id];
  const [name, quality, sell, bop, reqLevel] = info;
  if (!name || /^(Deprecated|DEPRECATED|zzOLD|\[PH\]|OLD)/.test(name) || /\(old\)|\bTEST\b|\bUNUSED\b/i.test(name)) continue;
  const list = sources.get(id) ?? [];
  // Farmable first, then most units per kill; a rate resting on a handful of corpses counts half.
  const rank = (x: { s: Source; rough: boolean }): number => (x.rough ? x.s[2] / 2 : x.s[2]);
  list.sort((a, b) => a.s[3] - b.s[3] || rank(b) - rank(a) || b.s[1] - a.s[1]);
  let src: ItemSources;
  if (vendorUnlimited.has(id) || (!cl && Q.item.get(id)?.vendors.length)) src = 'v';
  else if (list.length) src = list.slice(0, 12).map((x) => x.s);
  else src = cl ? [] : null;
  let flags = 0;
  if (bop) flags |= 1;
  if (classOf(id)[0] === 12) flags |= 2;
  if (!cl) flags |= 4; // new in Forever
  if (isMade(id)) flags |= 8;
  items[id] = [name, QL[quality] ?? 'C', category(id, name, quality), iconOf(id), sell, src, flags, list.length, reqLevel];
}
log(`${Object.keys(items).length} items, ${sources.size} with a known source`);

/** Where a mob spawns in Forever (QuestieDB): zone -> flat [x, y, x, y, ...] in tenths of a percent of the zone map. */
function spawnPoints(npc: number): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [zone, pts] of Object.entries(Q.npc.get(npc)?.spawns ?? {})) {
    const flat = pts.filter(([x = -1, y = -1]) => x >= 0 && x <= 100 && y >= 0 && y <= 100).flatMap(([x = 0, y = 0]) => [Math.round(x * 10), Math.round(y * 10)]);
    if (flat.length) out[zone] = flat;
  }
  return out;
}

/* ---------- write ---------- */
fs.rmSync(OUT, { recursive: true, force: true });
const write = (file: string, data: unknown): void => void writeJson(path.join(OUT, file), data);
write('items.json', items);
write('mobs.json', mobs);
write('categories.json', CATS);
const chunks: PoolChunk[] = Array.from({ length: POOL_CHUNKS }, () => ({}));
for (const m of mobs) {
  const chunk = chunks[m[0] % POOL_CHUNKS];
  if (chunk) chunk[m[0]] = { l: pools.get(m[0]) ?? [], s: skins.get(m[0]) ?? [], m: spawnPoints(m[0]) };
}
chunks.forEach((c, i) => write(`pool/${i}.json`, c));

const mobIds = mobs.map((m) => m[0]);
for (const lang of LANGS) {
  const i: Record<string, string> = {}, n: Record<string, string> = {};
  const client = new Map(W.loc[lang].map((r) => [r.ID ?? '', r.Display_lang ?? '']));
  for (const [id, it] of Object.entries(items)) {
    const v = client.get(id) || Q.itemLoc[lang].get(+id) || apiItem(+id)?.n[lang];
    if (v && v !== it[0]) i[id] = v;
  }
  for (const id of mobIds) {
    const v = Q.npcLoc[lang].get(id) || creatureName(id)?.[lang];
    if (v) n[id] = v;
  }
  write(`names/${lang}.json`, { i, n });
}
const version: Version = {
  hash, build: `Forever ${W.build}`, builtAt: Math.floor(Date.now() / 1000), pools: POOL_CHUNKS,
  forever: { kills: [...recs.values()].reduce((s, r) => s + r.opened, 0), mobs: recs.size, submissions: D.submissions, recordedUntil: D.built },
  sources: [
    { title: 'WoW Forever client data', repo: 'https://wago.tools', rev: W.build },
    { title: 'Forever Drop Tables contributors', repo: 'https://github.com/valcheffnet/DropTables', licence: 'CC BY-SA 4.0' },
    { title: 'EG Link, data from Efficient Games', repo: 'https://github.com/JIVESCORP/eg-link-output-wowf', licence: 'CC BY 4.0' },
    { title: 'QuestieDB (Forever)', repo: 'https://github.com/Questie/QuestieDB', licence: 'GPL-3.0' },
    { title: 'AllTheThings (WoW Forever)', repo: 'https://github.com/ATTWoWAddon/AllTheThings', licence: 'MIT', ...(A.commit ? { rev: A.commit.slice(0, 7) } : {}) },
    { title: 'CMaNGOS classic-db', repo: 'https://github.com/cmangos/classic-db', licence: 'GPL-3.0' },
  ],
};
write('version.json', version);
log('wrote', OUT, hash);
