// The data files the pipeline writes to public/data and the web app reads. One definition for both sides.
// Types only (the browser build imports nothing at run time), so flag values are listed in comments.

/** Quality letters: Poor Common Uncommon Rare Epic Legendary Artifact Heirloom. */
export type Quality = 'P' | 'C' | 'U' | 'R' | 'E' | 'L' | 'A' | 'H';

/** Ways to get an item: mob drop, skinning, herbalism, mining (ore), fishing. */
export type SourceKind = 'm' | 's' | 'h' | 'o' | 'f';

/** A mob or skinning source: [kind, chance %, units per kill, notFarm (rare/boss/raid/town...), npc id]. */
export type MobSource = ['m' | 's', number, number, 0 | 1, number];
/** A node or fishing source: [kind, chance %, units per gather, 0, name, zone, skill]. */
export type NodeSource = ['h' | 'o' | 'f', number, number, 0, string, string, number];
export type Source = MobSource | NodeSource;

/** null: new in Forever with no known source yet; 'v': vendors sell it without limit; else the best sources. */
export type Sources = null | 'v' | Source[];

/**
 * items.json: id -> [name, quality, category, icon key, vendor sell price, sources, flags, source count, required level]
 * flags: 1 binds on pickup, 2 quest item, 4 new in Forever, 8 made by a profession
 */
export type ItemRow = [string, Quality, string, string | null, number, Sources, number, number, number];
export type Items = Record<string, ItemRow>;

/** Where a mob lives: w(orld) d(ungeon) r(aid) b(attleground) t(own) u(nknown). */
export type Kind = 'w' | 'd' | 'r' | 'b' | 't' | 'u';

/**
 * A loot pool entry: [item, chance %, units per kill, flags]
 * flags: 1 quest-only, 2 rate unknown, 4 skinning measured in Forever, 8 measured in Forever (10+ corpses),
 *        16 in the 1.12 table but not seen in Forever, 32 rough (few corpses, nothing to compare with)
 */
export type PoolEntry = [number, number, number, number];

/**
 * mobs.json: [id, name, min level, max level, rank, place, kind, spawns, coin per kill, corpses looted in Forever,
 *             flags, notable drops, pool size, respawn seconds (0 unknown), how many are up at once,
 *             health (0 unknown), typical yards between neighbouring spawn points (0 unknown or a single spawn)]
 * Respawn, up-at-once, health and spawn spacing come from the 1.12 tables (a rare that picks one of five spots is up
 * 1 at a time).
 * flags: 1 faction NPC, 2 event only, 4 new in Forever, 8 skinnable, 16 coin measured in Forever, 32 skull level,
 *        64 level and health estimated (Forever's new dungeons and raids: the dungeons step)
 */
export type MobRow = [number, string, number, number, number, string, Kind, number, number, number, number, PoolEntry[], number, number, number, number, number, number];

/** pool/<n>.json: every mob's full loot (l) and skinning (s) tables; a mob is in chunk id % pools. */
/** A mob's loot (l), skins (s) and spawn points (m: Forever zone id -> flat [x, y, ...] in tenths of a percent of that zone's map). */
export type PoolChunk = Record<string, { l: PoolEntry[]; s: PoolEntry[]; m?: Record<string, number[]> }>;

/** maps.json: Forever zone (area) id -> [the map image data/maps/<id>.webp it is on, that map's name]. */
export type Maps = Record<string, [number, string]>;

/** names/<lang>.json: item and mob names in that language (only where they differ from English). */
export interface Names {
  i: Record<string, string>;
  n: Record<string, string>;
}

export interface Category {
  key: string;
  label: string;
  farm: boolean;
}

export interface Version {
  hash: string;
  build: string;
  builtAt: number;
  pools: number;
  forever: { kills: number; mobs: number; submissions: number; recordedUntil: number | string };
  sources: { title: string; repo: string; licence?: string; rev?: string }[];
}

export type Faction = 'alliance' | 'horde' | 'neutral';

export interface House {
  key: string;
  region: string;
  id: number;
  faction: Faction;
  group: string;
  ruleset: string;
  ts: number;
  items: number;
}

/** meta.json: the auction houses and when the data was made. */
export interface Meta {
  generated: number;
  houses: House[];
  categories: Category[];
  loot: { build: string; hash: string; kills: number };
}

/** A row of a house file: [item, market price, cheapest, units listed, 24h change %, sold/day, gold/day, price history, listed history, last seen]. */
export type MarketRow = [number, number | null, number | null, number, number | null, number, number, (number | null)[], number[], number | null];

/**
 * A mob's value on one house: [id, copper per 100 kills, of which from AH sales, best AH drops [item, chance %]].
 * Skinnable mobs add what skinning every corpse adds on top (copper per 100 kills, of which AH) and the best AH
 * items of loot and skins together. A skin that also drops shares one day's sales with the drop, so it is not
 * counted twice.
 */
export type MobValue =
  | [number, number, number, [number, number][]]
  | [number, number, number, [number, number][], number, number, [number, number][]];

/** h/<key>.json: one auction house. */
export interface HouseFile {
  ts: number;
  refTs: number;
  flowHours: number;
  spark: number[];
  rows: MarketRow[];
  mobs: MobValue[];
  /**
   * Mobs worth far more than usual right now (a display warning; ranking is unchanged): mob -> [today's value / value at
   * each drop's usual price (its median over the kept price history), the drop whose price moved the value most].
   */
  spikes?: Record<string, [number, number]>;
  /** Mobs whose gold is mostly drops selling under 20 a day (a display warning): mob -> [% of its gold, the main such drop]. */
  thin?: Record<string, [number, number]>;
  loot: string;
}

/**
 * icons.json: where each icon sits on the sprite sheets data/icons/<sheet>.webp (cols icons of size px per row).
 * An item's icon key is its items.json icon.
 */
export interface Icons {
  size: number;
  cols: number;
  sheets: string[];
  at: Record<string, [number, number]>;
}

/** tips/<language>/<n>.json: an item's in-game tooltip (item id % 64 = n), line by line: colour (0 white, 1 green: effects,
 *  2 gold: set and flavour, 3 grey), the text, and what stands at the right end of the line (weapon speed, armor type). */
export type Tips = Record<string, ([0 | 1 | 2 | 3, string] | [0 | 1 | 2 | 3, string, string])[]>;

/** Herb and ore nodes for gathering routes (public/data/nodes.json). */
export type NodeYield = [item: number, pct: number, units: number, amounts?: number[]];
export interface NodesFile {
  /** node object -> [name, 'h' herb | 'o' ore, skill needed, yields [item, % of gathers it comes up in, units per gather on average (the gathers
   *  without any counted, so don't multiply by the % again),
   *  for a herb node's herbs the least a gather gives, then the % of gathers giving that many, one more, ...], typical respawn s,
   *  gathers a node gives before it's gone (on average; ore veins take several swings)] */
  types: Record<string, [string, 'h' | 'o', number, NodeYield[], number, number]>;
  /** zone (area id) -> its map in world yards (box [minX, minY, maxX, maxY]; x runs north, y west), every node site
   *  [x %, y % on the zone map, the nodes that can grow there, height in world yards when known], and per node the share
   *  of its sites up at once. pools: which of a node's pools each of its sites is in, in the sites' order, when there are
   *  several: a picked node comes back somewhere in its own */
  zones: Record<string, { map: number; box: [number, number, number, number]; sites: [number, number, number[], number?][]; up: Record<string, number>; pools?: Record<string, number[]> }>;
}

/** Travel between one zone's herb sites over its terrain (public/data/paths/<zone>.json). */
export interface PathsFile {
  /** the fall settings: the share of health a cliff drop may cost */
  falls: number[];
  /** per fall setting: site (its index in nodes.json's zone sites) -> its nearest sites by travel
   *  [site, yards ridden, yards swum, the leg's shape (an index into the zone's shapes file), seconds lost to mobs on
   *  the way, at lib/paths.ts's REF_DPS, and the health of the ordinary mobs fought in them (both absent: none)] */
  legs: Record<string, ([number, number, number, number] | [number, number, number, number, number, number])[]>[];
  /** site -> what a gatherer fights there: [health of the mobs in reach, 1 if that pull would overwhelm a character at
   *  the reference DPS and health (the site is skipped)] (absent: none) */
  fight?: Record<string, [number, number]>;
}

/** The lines of one zone's legs (public/data/paths/<zone>.shapes.json, loaded only to draw a route): the line ridden
 *  from one site to the next, as x, y pairs in hundredths of a percent of the zone map. */
export type ShapesFile = number[][];

/** Herb loops worked out ahead of time (public/data/routes/index.json): for every zone, the best loop for each
 *  combination of settings, chosen at reference prices (the median over every auction house). A page prices a loop
 *  at its own house from the herbs a lap yields. */
export interface RoutesIndex {
  /** when the loops were worked out (unix seconds) */
  built: number;
  /** yards off a loop that a node still shows on the minimap */
  sight: number;
  /** the settings worked out: a combination's number is
   *  ((hops * speeds.length + speed) * falls.length + fall) * skills.length + skill */
  hops: number[];
  speeds: number[];
  falls: string[];
  skills: number[];
  /** damage a second the fights are in the loops' lap times at */
  dps: number;
  /** the nodes on the loops, as in nodes.json: what a gather yields, respawn seconds, gathers a node */
  types: Record<string, [NodeYield[], number, number]>;
  /** zone (area id) -> per combination: the loop's index in the zone's file (routes/<zone>.json), or -1 for none */
  zones: Record<string, { name: string; combos: number[]; loops: RouteSummary[] }>;
}
/** What an hour of a loop is worked out from (web/picks.ts): [seconds riding a lap, spots in sight, highest skill on it, health of the
 *  mobs fought on the way (in the riding seconds, at the reference damage a second, routes.ts's DPS), per pool of a node:
 *  [node, how many it keeps up, the share of its spots in sight, health of the mobs fought at one of its nodes, seconds it takes
 *  to turn off for one][]]. */
export type RouteSummary = [number, number, number, number, [number, number, number, number, number][]];
/** One zone's loops (public/data/routes/<zone>.json), to draw: per loop, the sites in sight that are ridden to when a node is up, and
 *  stop by stop [site, seconds spent on nodes on the way to the next stop, seconds riding there, the line ridden (x, y pairs in
 *  hundredths of a percent of the zone map)]. */
export type RouteLines = [number[], [number, number, number, number[]][]][];

/** Mobs that attack a level-60 gatherer, per zone (state/terrain/hostile.json, made by nodes.ts for paths.ts):
 *  [x %, y % of the zone map, level, health, elite (1) or not (0)]. */
export type HostileFile = Record<string, [number, number, number, number, number, number][]>;
/** fights.json (nodes.ts): what comes into a pull when farming a mob. pulls: npc -> [its spawn points, [how many of
 *  them, [other npc, how many of it come][]][]] (points where nothing else comes aren't listed); mobs: each npc that
 *  comes -> [health, melee damage a second, 1 if elite]. */
export interface FightsFile { mobs: Record<string, [number, number, number]>; pulls: Record<string, [number, [number, [number, number][]][]]> }
/** dungeons.json (the dungeons step): dungeon -> its levels (the middle of its kills), mobs ([npc, how many]), and the
 *  objects inside that can be looted: [name, kind (c chest or crate, g loot on the ground, h herb, o ore), skill a node
 *  needs, how many (pooled spawns count in part), [item, units one opening gives][], its object id]; bosses: its boss
 *  mobs (one a run doesn't always have counts in part); few: Forever's new dungeon, with no 1.12 data: how many of each mob a run has comes from the
 *  recorded kills. */
export type DungeonsFile = Record<string, { lv: [number, number]; mobs: [number, number][]; bosses?: number[]; boxes: [string, 'c' | 'g' | 'h' | 'o', number, number, [number, number][], number][]; packs?: number; walk?: number; group?: number; reals?: number[]; few?: 1 }>;
/** state/dungeons/spawns.json (the dungeons step, for dungeon-routes.ts): where everything in a dungeon stands, world yards.
 *  mobs: [npc, x, y, z, how many of it are there on average]; things: its lootable objects, [object, x, y, z, how many].
 *  place: the dungeon a run of several is part of; calm: mobs that attack no one. missed: how many times less fully Wowhead records a dungeon's trash than its bosses (all five loot a boss). */
export interface DungeonSpawns { missed: number; runs: Record<string, { map: number; place: string; calm: number[]; mobs: [number, number, number, number, number, (number | number[])?][]; things: [number, number, number, number, number][] }> }
/** dungeon-runs.json (dungeon-routes.ts): the quickest run of each dungeon through its bosses, with what's in the way.
 *  mobs: [npc, how many killed][]; boxes: how many of each of its lootable objects are near the way (in dungeons.json's
 *  order); walk: yards on foot; map: its map and route, dungeon-maps/<map>.json (absent for most of Forever's new dungeons:
 *  where their mobs stand isn't known, and they lose the share of their trash groups leave elsewhere). */
export interface DungeonRun { mobs: [number, number][]; boxes: number[]; walk?: number; map?: string }
export type DungeonRuns = Record<string, DungeonRun>;
/** dungeon-times.json (the dungeons step): how long groups that know the place really take: [minutes, recorded runs, the
 *  dungeons they are for (together)][]. */
export type DungeonTimes = [number, number, string[]][];
/** Where a mob stands: [yards east, yards south (of the picture's corner), height, [npc, how many on average][] (several
 *  where the spot is one of several mobs)]. */
export type DungeonSpot = [number, number, number, [number, number][]];
/** dungeon-maps/<dungeon>.json (dungeon-routes.ts): a dungeon's route on its map picture (.webp beside it, size yards
 *  wide and high, north up; .floors.json: its floors, for the 3D view). way: the line walked, [east, south, height];
 *  walked: yards walked at each of its points; pulls: in order, where on the way (an index), its boss, who stands where;
 *  quests: quest stops close to the way, [where on the way, where, what's there, the quests' names]; left: packs left
 *  standing, and how many yards off the way; also: killed on a run, where isn't known. */
export interface DungeonMap {
  size: [number, number];
  way: [number, number, number][];
  walked: number[];
  pulls: { at: number; boss?: number; spots: DungeonSpot[] }[];
  quests: [number, [number, number, number], string, string[]][];
  left: { off: number; spots: DungeonSpot[] }[];
  also: [number, number][];
  /** where the way passes over or under itself the map is cut in parts, each with its own picture (<dungeon>.<part>.webp, from
   *  1): where on the way each starts */
  parts?: number[];
  run: DungeonRun;
}
/** dungeon-maps/<dungeon>.floors.json: [lowest height, base64 of 16-bit whole numbers: yards east, yards south, twentieths
 *  of a yard above the lowest, for every square yard of floor near the route]. */
export type DungeonFloors = [number, string];
/** dungeon-pools.json (dungeon-routes.ts): everything a full clear of each dungeon drops, its bosses' loot tables combined
 *  and its trash's, from every mob's full table (mobs.json holds only each one's likeliest drops): [item, units a full
 *  clear, units a boss run][]. skins: what skinning every corpse adds. */
export type DungeonPool = [number, number, number][];
export type DungeonPools = Record<string, { boss: DungeonPool; trash: DungeonPool; skins: { boss: DungeonPool; trash: DungeonPool } }>;
/** reals.json (the dungeons step): what a Tarnished Undermine Real buys. crate: the crate Booty Bay's Undermine Trader sells
 *  for cost Reals; items: what one holds on average, [item, units]; opened: how many openings that comes from. A
 *  dungeon's reals (above) are its bosses that give each player one, once a day. */
export interface RealsFile { crate: number; cost: number; opened: number; items: [number, number][] }
/** source/wowhead.json (wowhead.ts): what Wowhead's WoW Forever database has recorded, read by hand for the mobs, crates
 *  and chests our own sources know too little of ("npc:<id>", "item:<id>", "object:<id>"). of: corpses looted (or crates
 *  opened, corpses skinned); items: how many of those had it, and how many at a time when that isn't one (on average, and at
 *  most); coin: copper
 *  a corpse; rank: 0 normal, 1 elite, 2 rare elite, 3 boss, 4 rare; pins: where an object stands, or a mob of one of
 *  the new dungeons placed from its pins (dungeons/pinned-places.ts) was looted, map name -> [x %, y %][]. */
export interface WowheadTable { of: number; items: Record<string, [n: number, each?: number, most?: number]> }
export type WowheadFile = Record<string, { name: string; day: string; rank?: number; lv?: [number, number]; coin?: number; drops?: WowheadTable; skin?: WowheadTable; pins?: Record<string, [number, number][]> }>;
