// Finds where each mob lives.
import type { PlaceKind } from '../../schema/mob.ts';
import type { Findings } from '../sources/all-the-things/database.ts';
import type { ClassicCreature } from '../sources/classic.ts';
import type { RecordedMob } from '../sources/drop-tables.ts';
import { type Row, readNumber } from '../table.ts';
import { type Areas, findZone } from './areas.ts';
import type { KnownNpc } from './npcs.ts';

/** Where a mob lives. */
interface Place {
  readonly name: string;
  readonly kind: PlaceKind;
}

/** What places are worked out from. */
interface PlaceSources {
  readonly npcs: ReadonlyMap<number, KnownNpc>;
  readonly areas: Areas;
  /** The client's table of maps. */
  readonly maps: readonly Row[];
  readonly creatures: ReadonlyMap<number, ClassicCreature>;
  readonly findings: Pick<Findings, 'creatures'>;
  readonly recorded: ReadonlyMap<number, RecordedMob>;
  /** The bosses of one of WoW Forever's own instances. */
  readonly listBosses: (instance: string) => readonly number[];
}

interface PlaceFinder {
  readonly find: (mobId: number) => Place;
  /** The outdoor zones on whose maps the client shows the bosses of each new instance. */
  readonly outdoorZones: ReadonlyMap<string, ReadonlySet<string>>;
}

/** The instances of the 1.12 game, by the ID of their map. */
const INSTANCES: ReadonlyMap<number, string> = new Map([
  [30, 'Alterac Valley'],
  [33, 'Shadowfang Keep'],
  [34, 'The Stockade'],
  [36, 'The Deadmines'],
  [43, 'Wailing Caverns'],
  [47, 'Razorfen Kraul'],
  [48, 'Blackfathom Deeps'],
  [70, 'Uldaman'],
  [90, 'Gnomeregan'],
  [109, 'Sunken Temple'],
  [129, 'Razorfen Downs'],
  [189, 'Scarlet Monastery'],
  [209, "Zul'Farrak"],
  [229, 'Blackrock Spire'],
  [230, 'Blackrock Depths'],
  [249, "Onyxia's Lair"],
  [289, 'Scholomance'],
  [309, "Zul'Gurub"],
  [329, 'Stratholme'],
  [349, 'Maraudon'],
  [369, 'Deeprun Tram'],
  [389, 'Ragefire Chasm'],
  [409, 'Molten Core'],
  [429, 'Dire Maul'],
  [449, "Champions' Hall"],
  [450, 'Hall of Legends'],
  [469, 'Blackwing Lair'],
  [489, 'Warsong Gulch'],
  [509, "Ruins of Ahn'Qiraj"],
  [529, 'Arathi Basin'],
  [531, "Temple of Ahn'Qiraj"],
  [533, 'Naxxramas'],
]);
const INSTANCE_NAMES: ReadonlySet<string> = new Set(INSTANCES.values());
/** Two instances that the client's table of areas has on an outdoor map. */
const OUTDOOR_INSTANCES: ReadonlyMap<string, string> = new Map([
  ["The Temple of Atal'Hakkar", 'Sunken Temple'],
  ['Blackrock Spire', 'Blackrock Spire'],
]);
/** Other names that AllTheThings has for instances of the 1.12 game. */
const OTHER_NAMES: ReadonlySet<string> = new Set(['Deadmines', "The Temple of Atal'hakkar"]);
const RAIDS: ReadonlySet<string> = new Set([
  'Molten Core',
  'Blackwing Lair',
  "Onyxia's Lair",
  "Zul'Gurub",
  "Ruins of Ahn'Qiraj",
  "Temple of Ahn'Qiraj",
  'Naxxramas',
  'Hyjal Summit',
  'Barrow Deeps',
]);
const BATTLEGROUNDS: ReadonlySet<string> = new Set(['Alterac Valley', 'Warsong Gulch', 'Arathi Basin']);
const TOWNS: ReadonlySet<string> = new Set([
  'Stormwind City',
  'Orgrimmar',
  'Ironforge',
  'Thunder Bluff',
  'Darnassus',
  'Undercity',
  'Deeprun Tram',
  "Champions' Hall",
  'Hall of Legends',
]);
/** Mobs of the 1.12 game that a script calls, so that no source has a place for them. */
const CALLED_MOBS: ReadonlyMap<string, readonly number[]> = new Map([
  ['Molten Core', [11502, 11663, 11664]],
  ['Blackwing Lair', [11583]],
  ['Naxxramas', [15989]],
  ["Onyxia's Lair", [12739]],
  ["Zul'Gurub", [14988, 15068, 15082, 15083, 15084, 15085, 15114]],
  ['Alterac Valley', [13256, 13419]],
  ['Silithus', [14435, 15740, 15741, 15742, 15215, 15286]],
  ['Emerald Dragon portals', [14887, 14888, 14889, 14890]],
]);
const ALTERAC_VALLEY_UNIT =
  /^(Frostwolf|Stormpike|Winterax|Dun Baldar|Iceblood|Tower Point|Icewing|Stonehearth|East Frostwolf|West Frostwolf|Seasoned|Veteran|Champion) |Commando$|Reaver$|Korrak|Warmaster Garrick|Master Engineer Zinfizzlex/;
/** The two continents are maps 0 and 1. */
const LAST_CONTINENT = 1;
/** The kinds of map in the client's table from which on they are of one zone, and not of a continent. */
const ZONE_MAP = 3;

const findKind = (name: string, isInstance: boolean): PlaceKind => {
  if (BATTLEGROUNDS.has(name)) return 'battleground';
  if (TOWNS.has(name)) return 'town';
  if (RAIDS.has(name)) return 'raid';
  return isInstance ? 'dungeon' : 'world';
};

const createInstance = (name: string): Place => ({ name, kind: findKind(name, true) });
const createZone = (name: string): Place => ({ name, kind: findKind(name, false) });

/** A name in small letters without its article, as the client and AllTheThings don't agree on "The Hall of Thanes". */
const simplifyName = (name: string): string => name.replace(/^The /, '').toLowerCase();

/** The names of the instances that AllTheThings puts mobs in, by their simple name. */
const listInstanceNames = ({ creatures }: Pick<Findings, 'creatures'>): ReadonlyMap<string, string> =>
  new Map([...creatures.values()].flatMap(({ instance }) => (instance ? [[simplifyName(instance), instance]] : [])));

const listCalledMobs = (): ReadonlyMap<number, Place> =>
  new Map(
    [...CALLED_MOBS].flatMap(([name, mobIds]) => {
      const place: Place = INSTANCE_NAMES.has(name) ? createInstance(name) : { name, kind: 'world' };
      return mobIds.map((mobId) => [mobId, place] as const);
    }),
  );

/** The zones where a character has places, the ones with the most first. */
const listZoneIds = (npc: KnownNpc | undefined): readonly number[] => {
  if (!npc) return [];
  const zoneIds = [...npc.spawns].toSorted(([, first], [, second]) => second.length - first.length).map(([zoneId]) => zoneId);
  return npc.zoneId ? [...zoneIds, npc.zoneId] : zoneIds;
};

const isOldInstance = (name: string): boolean => INSTANCE_NAMES.has(name) || OTHER_NAMES.has(name);

/** Finds the place that belongs to the zone where a character stands. */
const createZoneFinder = (areas: Areas, instanceNames: ReadonlyMap<string, string>) => (npc: KnownNpc | undefined): Place | null => {
  const zone = listZoneIds(npc).map((zoneId) => findZone(areas, zoneId)).find((area) => area?.name);
  if (!zone) return null;
  const isOutdoors = zone.mapId <= LAST_CONTINENT;
  const instance = INSTANCES.get(zone.mapId) ?? OUTDOOR_INSTANCES.get(zone.name) ?? (INSTANCE_NAMES.has(zone.name) ? zone.name : null);
  const newInstance = isOutdoors ? null : instanceNames.get(simplifyName(zone.name));
  const name = instance ?? newInstance;
  return name ? createInstance(name) : createZone(zone.name);
};

/** Finds the place by the maps on which players or AllTheThings saw a mob, the one with the most sightings first. */
const createMapFinder = ({ maps, recorded, findings }: PlaceSources) => {
  const names = new Map(maps.filter((row) => readNumber(row, 'Type') >= ZONE_MAP).map((row) => [readNumber(row, 'ID'), row.Name_lang ?? '']));
  return (mobId: number): Place | null => {
    const seen = [...(recorded.get(mobId)?.maps ?? []), ...(findings.creatures.get(mobId)?.maps ?? [])];
    const name = seen
      .toSorted(([, first], [, second]) => second - first)
      .map(([mapId]) => names.get(mapId))
      .find((mapName) => mapName !== undefined);
    return name === undefined ? null : createZone(name);
  };
};

/**
 * The bosses of the new instances, and the outdoor zones that the client shows them on: it has those of the City of Dalaran
 * on the map of the Alterac Mountains.
 */
const listNewBosses = ({ npcs, areas, listBosses }: PlaceSources, instanceNames: ReadonlyMap<string, string>): Pick<PlaceFinder, 'outdoorZones'> & { readonly places: ReadonlyMap<number, Place> } => {
  const instances = [...instanceNames.values()].filter((name) => !isOldInstance(name)).map((name) => ({ name, bossIds: listBosses(name) }));
  const findOutdoorZones = (mobId: number): readonly string[] =>
    [...(npcs.get(mobId)?.spawns.keys() ?? [])].map((zoneId) => findZone(areas, zoneId)).flatMap((zone) => (zone && zone.mapId <= LAST_CONTINENT ? [zone.name] : []));
  return {
    places: new Map(instances.flatMap(({ name, bossIds }) => bossIds.map((mobId) => [mobId, createInstance(name)] as const))),
    outdoorZones: new Map(instances.map(({ name, bossIds }) => [name, new Set(bossIds.flatMap(findOutdoorZones))])),
  };
};

const createPlaceFinder = (sources: PlaceSources): PlaceFinder => {
  const { npcs, areas, creatures, findings } = sources;
  const instanceNames = listInstanceNames(findings);
  const calledMobs = listCalledMobs();
  const { places: bosses, outdoorZones } = listNewBosses(sources, instanceNames);
  const findByZone = createZoneFinder(areas, instanceNames);
  const findByMap = createMapFinder(sources);
  const find = (mobId: number): Place => {
    // The places of a called mob can be wrong: Gahz'ranka is fished up in Zul'Gurub, and has one in Zul'Farrak.
    const known = calledMobs.get(mobId) ?? bosses.get(mobId) ?? findByZone(npcs.get(mobId));
    if (known) return known;
    const instance = INSTANCES.get(creatures.get(mobId)?.mapId ?? -1) ?? findings.creatures.get(mobId)?.instance;
    if (instance) return createInstance(instance);
    const npc = npcs.get(mobId);
    if (npc?.zoneId === 0 && ALTERAC_VALLEY_UNIT.test(npc.name)) return createInstance('Alterac Valley');
    return findByMap(mobId) ?? { name: 'Unknown location', kind: 'unknown' };
  };
  return { find, outdoorZones };
};

export { createPlaceFinder };
export type { Place, PlaceFinder, PlaceSources };
