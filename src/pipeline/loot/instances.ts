// Puts mobs into the instance that they belong to where no source has a place for them, by what they share with its mobs.
import type { Drop, Mob, PlaceKind } from '../../schema/mob.ts';
import type { Place } from './places.ts';

/** The players who recorded an instance's mobs. */
interface Crew {
  readonly place: Place;
  readonly players: ReadonlySet<string>;
}

/** What the players who recorded each mob say about its place. */
interface RecorderSources {
  /** The players who recorded a mob. */
  readonly findRecorders: (mobId: number) => ReadonlySet<string>;
  readonly outdoorZones: ReadonlyMap<string, ReadonlySet<string>>;
}

/** Finds the drops of a mob. */
type FindDrops = (mobId: number) => readonly Drop[];

/** Rarer drops are world drops, which say nothing about a place. */
const LEAST_CHANCE = 0.5;
/** A mob belongs to an instance that shares this many of its drops, and this part of all the shared ones. */
const SHARED_LOOT = { drops: 3, part: 0.6 };
/** A mob needs this many players for them to say anything. */
const ENOUGH_RECORDERS = 4;
/** The players of an instance are those who recorded at least this part of its mobs. */
const REGULAR_PART = 0.25;
/**
 * How alike the players of a mob and of an instance have to be, and how many times more alike than those of the next instance.
 * On the mobs with a known instance, these limits placed 438 right and none wrong, and left the others undecided.
 */
const ALIKE = { least: 0.4, lead: 1.5 };
/** The instances of the 1.12 game with a boss of level 63 that aren't raids. */
const HIGH_DUNGEONS: ReadonlySet<string> = new Set(['Blackrock Spire', 'Blackrock Depths', 'Stratholme', 'Scholomance', 'Dire Maul']);
const RAID_BOSS_LEVEL = 63;

const isInstance = (kind: PlaceKind): boolean => kind === 'dungeon' || kind === 'raid';
const moveMob = (mob: Mob, { name, kind }: Place): Mob => ({ ...mob, place: name, placeKind: kind });

/** The instances where each item drops. */
const listItemPlaces = (mobs: readonly Mob[], findDrops: FindDrops): ReadonlyMap<number, ReadonlyMap<string, Place>> => {
  const places = new Map<number, Map<string, Place>>();
  for (const { id, place, placeKind } of mobs) {
    if (!isInstance(placeKind)) continue;
    for (const { itemId, chance } of findDrops(id)) {
      if (chance < LEAST_CHANCE) continue;
      const known = places.get(itemId) ?? new Map<string, Place>();
      places.set(itemId, known.set(place, known.get(place) ?? { name: place, kind: placeKind }));
    }
  }
  return places;
};

/** Places the mobs without any place, such as bosses that a script calls, in the instance that drops the same items. */
const placeByLoot = (mobs: readonly Mob[], findDrops: FindDrops): readonly Mob[] => {
  const itemPlaces = listItemPlaces(mobs, findDrops);
  return mobs.map((mob) => {
    if (mob.placeKind !== 'unknown') return mob;
    const votes = findDrops(mob.id).flatMap(({ itemId, chance }) => (chance < LEAST_CHANCE ? [] : [...(itemPlaces.get(itemId)?.values() ?? [])]));
    const [best = []] = [...Map.groupBy(votes, ({ name }) => name).values()].toSorted((first, second) => second.length - first.length);
    const [place] = best;
    return place && best.length >= SHARED_LOOT.drops && best.length >= votes.length * SHARED_LOOT.part ? moveMob(mob, place) : mob;
  });
};

const listCrews = (mobs: readonly Mob[], findRecorders: RecorderSources['findRecorders']): readonly Crew[] => {
  const recorded = mobs.filter(({ id, placeKind }) => isInstance(placeKind) && findRecorders(id).size > 0);
  return [...Map.groupBy(recorded, ({ place }) => place)].flatMap(([name, group]) => {
    const [first] = group;
    if (!first) return [];
    const records = Map.groupBy(group.flatMap(({ id }) => [...findRecorders(id)]), (player) => player);
    const enough = Math.max(1, group.length * REGULAR_PART);
    return [{ place: { name, kind: first.placeKind }, players: new Set([...records].filter(([, { length }]) => length >= enough).map(([player]) => player)) }];
  });
};

/** The part of all the players in two groups that are in both. */
const compareGroups = (first: ReadonlySet<string>, second: ReadonlySet<string>): number => {
  const shared = [...first].filter((player) => second.has(player)).length;
  return shared / Math.max(1, first.size + second.size - shared);
};

/**
 * Places a mob in the instance that nearly the same players recorded. That goes for mobs without a place, which are much of
 * the new dungeons, and for new mobs in a zone that the client shows the instance's bosses in. Other mobs stay outdoors, as
 * many stand in front of an entrance.
 */
const placeByRecorders = (mobs: readonly Mob[], { findRecorders, outdoorZones }: RecorderSources): readonly Mob[] => {
  const crews = listCrews(mobs, findRecorders);
  return mobs.map((mob) => {
    const isOutdoors = mob.placeKind === 'world' && mob.isNew;
    const recorders = findRecorders(mob.id);
    if ((mob.placeKind !== 'unknown' && !isOutdoors) || recorders.size < ENOUGH_RECORDERS) return mob;
    const ranked = crews.map(({ place, players }) => ({ place, likeness: compareGroups(recorders, players) })).toSorted((first, second) => second.likeness - first.likeness);
    const [best, next] = ranked;
    if (!best || best.likeness < ALIKE.least || best.likeness < ALIKE.lead * (next?.likeness ?? 0)) return mob;
    return isOutdoors && !outdoorZones.get(best.place.name)?.has(mob.place) ? mob : moveMob(mob, best.place);
  });
};

/** Names the mobs that have only a number. They are a part of every run in an instance, and are left out elsewhere. */
const nameMobs = (mobs: readonly Mob[]): readonly Mob[] =>
  mobs.flatMap((mob) => {
    if (mob.name !== '') return [mob];
    return isInstance(mob.placeKind) ? [{ ...mob, name: 'Unnamed mob' }] : [];
  });

/** Makes a raid of every new dungeon with a boss at the raids' level. */
const markRaids = (mobs: readonly Mob[]): readonly Mob[] => {
  const raids = new Set(
    mobs.filter(({ placeKind, rank, levels, place }) => placeKind === 'dungeon' && rank === 'boss' && levels.high >= RAID_BOSS_LEVEL && !HIGH_DUNGEONS.has(place)).map(({ place }) => place),
  );
  return mobs.map((mob) => (mob.placeKind === 'dungeon' && raids.has(mob.place) ? { ...mob, placeKind: 'raid' } : mob));
};

export { markRaids, nameMobs, placeByLoot, placeByRecorders };
export type { FindDrops, RecorderSources };
