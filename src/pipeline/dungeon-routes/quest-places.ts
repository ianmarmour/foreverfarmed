// Where the quests of a dungeon send its players.
import type { DungeonSpawns, Place } from '../dungeons/places/spawn-file.ts';
import type { ClassicWorld } from '../sources/classic.ts';
import type { DungeonQuest, QuestTarget } from '../sources/dungeon-guide.ts';

/** Something that quests need, in all the places where it can be. */
interface QuestPlaces {
  /** The name of who or what is there. */
  readonly target: string;
  readonly quests: readonly string[];
  readonly places: readonly Place[];
}

/** Someone or something with a name, and where it is on the dungeon's map. */
type NamedPlaces = Omit<QuestPlaces, 'quests'>;

interface QuestSources {
  readonly world: ClassicWorld;
  readonly spawns: DungeonSpawns;
  readonly findMobName: (mobId: number) => string;
}

/** A target in more places than this is no stop, because a run comes by enough of them. */
const MOST_PLACES = 3;

/** Finds whom or what a target is about. An item is in whatever can be looted for it. */
const findTargets = ({ kind, id }: QuestTarget, mapId: number, { world, findMobName }: QuestSources): readonly NamedPlaces[] => {
  const { objects, objectSpawns, fixtures, instanceSpawns } = world;
  const pickPlaces = (all: readonly (Place & { readonly mapId: number })[]): readonly Place[] => all.filter((place) => place.mapId === mapId).map(({ x, y, z }) => ({ x, y, z }));
  if (kind === 'npc') return [{ target: findMobName(id), places: pickPlaces(instanceSpawns.get(id) ?? []) }];
  const objectIds = kind === 'object' ? [id] : [...objects].filter(([, { loot }]) => loot.has(id)).map(([objectId]) => objectId);
  return objectIds.map((objectId) => {
    const fixture = fixtures.get(objectId);
    return { target: objects.get(objectId)?.name ?? fixture?.name ?? '', places: pickPlaces([...(objectSpawns.get(objectId) ?? []), ...(fixture?.places ?? [])]) };
  });
};

/** Finds the dungeon that a place belongs to. Of several dungeons on one map, it is the one with the closest mob. */
const findOwner = ({ x, y, z }: Place, runs: DungeonSpawns['runs'], names: readonly string[]): string | undefined => {
  const distances = names.map((name) => ({ name, yards: Math.min(...(runs[name]?.mobs ?? []).map((mob) => Math.hypot(mob.x - x, mob.y - y, (mob.z - z) * 2))) }));
  return distances.toSorted((first, second) => first.yards - second.yards)[0]?.name;
};

/** Lists what a dungeon's quests need and where it is. Quests that need the same share a stop. */
const listQuestPlaces = (name: string, quests: readonly DungeonQuest[], sources: QuestSources): readonly QuestPlaces[] => {
  const { runs } = sources.spawns;
  const mapId = runs[name]?.mapId ?? -1;
  const onMap = Object.keys(runs).filter((run) => runs[run]?.mapId === mapId);
  const stops = new Map<string, QuestPlaces>();
  for (const quest of quests) {
    for (const { target, places } of quest.targets.flatMap((needed) => findTargets(needed, mapId, sources))) {
      const here = places.filter((place) => onMap.length < 2 || findOwner(place, runs, onMap) === name);
      if (target === '' || here.length === 0 || places.length > MOST_PLACES) continue;
      const key = JSON.stringify(here);
      const known = stops.get(key) ?? { target, quests: [], places: here };
      stops.set(key, known.quests.includes(quest.name) ? known : { ...known, quests: [...known.quests, quest.name] });
    }
  }
  return [...stops.values()];
};

export { listQuestPlaces };
export type { QuestPlaces, QuestSources };
