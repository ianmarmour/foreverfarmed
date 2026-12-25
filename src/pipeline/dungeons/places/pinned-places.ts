// Where the mobs of the new dungeons stand that Wowhead has a map of. A pin on such a map is where a player looted the mob.
import { sumBy } from '../../../domain/statistics.ts';
import type { Dungeon, MobCount } from '../../../schema/dungeon.ts';
import { countTo } from '../../requests/batch.ts';
import { roundTo } from '../../round.ts';
import type { WowheadRecord } from '../../sources/wowhead.ts';
import type { MobSpawn, RunSpawns } from './spawn-file.ts';

/** A dungeon's map on Wowhead, and what it covers. Fitting all pins onto the floors of the client's rooms gave the edges. */
interface PinnedMap {
  readonly name: string;
  readonly mapId: number;
  /** Wowhead's name for the map. */
  readonly title: string;
  /** The world yards of its north and west edge. */
  readonly north: number;
  readonly west: number;
  /** The yards that it covers. */
  readonly height: number;
  readonly width: number;
  /** A height above every floor with pins. The mobs stand on the floor below it. */
  readonly ceiling: number;
  /** The mobs on a lower floor, and a height above that one. */
  readonly basement: { readonly ceiling: number; readonly mobIds: readonly number[] } | null;
}

/** A place in world yards. */
type Pin = readonly [north: number, west: number];

const PINNED_MAPS: readonly PinnedMap[] = [
  { name: 'Hall of Thanes', mapId: 3065, title: 'The Hall of Thanes', north: 613, west: 481.8, height: 732.5, width: 1104.7, ceiling: 512, basement: null },
  {
    name: 'City of Dalaran',
    mapId: 2959,
    title: 'City of Dalaran',
    north: 578,
    west: 933.4,
    height: 797,
    width: 1195.5,
    ceiling: 115,
    basement: { ceiling: 80, mobIds: [247126, 255066, 255068, 255069, 255070, 255072, 269134] }, // the undead in the sewers
  },
  { name: 'Ruins of Lordaeron', mapId: 2999, title: 'Ruins of Lordaeron', north: 2677.8, west: 1472.2, height: 1611.4, width: 2417.2, ceiling: 74, basement: null },
  {
    name: 'Excavation Site: Wetlands',
    mapId: 2998,
    title: 'Excavation Site: Wetlands',
    north: -2218.1,
    west: -341.7,
    height: 3044.7,
    width: 4567,
    ceiling: 174,
    basement: null,
  },
];

/** Settling the spots takes fewer rounds than this. */
const MAX_ROUNDS = 20;

const measureSquare = (first: Pin, second: Pin): number => (first[0] - second[0]) ** 2 + (first[1] - second[1]) ** 2;

/** The first entry with the lowest measure. */
const pickLowest = <Entry>([first, ...others]: readonly [Entry, ...Entry[]], measure: (entry: Entry) => number): Entry =>
  others.reduce((best, other) => (measure(other) < measure(best) ? other : best), first);

/** The pin that is closest to the middle of its group. */
const findMiddlePin = (pins: readonly [Pin, ...Pin[]]): Pin => {
  const center: Pin = [sumBy(pins, ([north]) => north) / pins.length, sumBy(pins, ([, west]) => west) / pins.length];
  return pickLowest(pins, (pin) => measureSquare(pin, center));
};

const isFilled = <Entry>(entries: readonly Entry[]): entries is readonly [Entry, ...Entry[]] => entries.length > 0;

/** Moves each spot to the middle of the pins that are closest to it. */
const moveSpots = (pins: readonly Pin[], spots: readonly [Pin, ...Pin[]]): readonly Pin[] => {
  const groups = Map.groupBy(pins, (pin) => pickLowest(spots, (spot) => measureSquare(spot, pin)));
  return [...new Set(spots)].flatMap((spot) => {
    const group = groups.get(spot) ?? [];
    return isFilled(group) ? [findMiddlePin(group)] : [];
  });
};

/** Finds the places where so many of a mob most likely stand, from where it was looted. */
const findSpots = (pins: readonly Pin[], count: number): readonly Pin[] => {
  if (!isFilled(pins) || count < 1) return [];
  const farthest = countTo(Math.min(count, pins.length) - 1).reduce<readonly [Pin, ...Pin[]]>((spots) => {
    const next = pickLowest(pins, (pin) => -Math.min(...spots.map((spot) => measureSquare(spot, pin))));
    return [...spots, next];
  }, [findMiddlePin(pins)]);
  let spots: readonly Pin[] = farthest;
  for (const _ of countTo(MAX_ROUNDS)) {
    const moved = isFilled(spots) ? moveSpots(pins, spots) : spots;
    if (moved.join() === spots.join()) break;
    spots = moved;
  }
  return spots;
};

const placeMob = ({ mobId, count }: MobCount, map: PinnedMap, record: WowheadRecord | undefined): readonly MobSpawn[] => {
  const pins = (record?.pins.get(map.title) ?? []).map(({ x, y }): Pin => [map.north - (y / 100) * map.height, map.west - (x / 100) * map.width]);
  const spots = findSpots(pins, Math.max(1, Math.round(count)));
  const ceiling = map.basement?.mobIds.includes(mobId) ? map.basement.ceiling : map.ceiling;
  return spots.map(([north, west]) => ({ mobId, x: roundTo(north, 1), y: roundTo(west, 1), z: ceiling, count: roundTo(count / spots.length, 3), roams: null }));
};

/** The places of the mobs in each dungeon that has a map on Wowhead, by its name. */
const listPinnedSpawns = (dungeons: Readonly<Record<string, Dungeon>>, records: ReadonlyMap<number, WowheadRecord>): readonly (readonly [name: string, spawns: RunSpawns])[] =>
  PINNED_MAPS.flatMap((map) => {
    const mobs = (dungeons[map.name]?.mobs ?? []).flatMap((counted) => placeMob(counted, map, records.get(counted.mobId)));
    return mobs.length === 0 ? [] : [[map.name, { mapId: map.mapId, place: map.name, calmIds: [], mobs, objects: [] }]];
  });

export { PINNED_MAPS, findSpots, listPinnedSpawns };
