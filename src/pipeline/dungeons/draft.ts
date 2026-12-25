// A dungeon of the 1.12 game before anything is worked out about it: who and what is inside.
import type { Mob } from '../../schema/mob.ts';
import { roundTo } from '../round.ts';
import type { ClassicWorld, InstanceSpawn } from '../sources/classic.ts';
import { groupPlaces, measureGap } from './places/packs.ts';
import type { MobSpawn, Place } from './places/spawn-file.ts';
import type { Wing, WingedDungeon } from './winged.ts';

/** A mob and how many of it a run has. */
interface CountedMob {
  readonly mob: Mob;
  readonly count: number;
}

/** One spawn of something to loot. */
interface PooledObject extends Place {
  readonly objectId: number;
  /** The pool that it belongs to, or 0. */
  readonly poolId: number;
}

interface DungeonDraft {
  readonly name: string;
  /** The dungeon that a wing belongs to, or the dungeon's own name. */
  readonly place: string;
  readonly mapId: number;
  readonly groupSize: number | null;
  readonly mobs: readonly CountedMob[];
  readonly mobSpawns: readonly MobSpawn[];
  readonly objects: readonly PooledObject[];
}

/** Spawns within this many yards of each other are in the same wing. */
const WING_YARDS = 40;

const createMobSpawn = (mobId: number, { x, y, z, count, roams }: InstanceSpawn): MobSpawn => ({ mobId, x, y, z, count, roams });

const listMobSpawns = (mobs: readonly Mob[], mapId: number, { instanceSpawns }: ClassicWorld): readonly MobSpawn[] =>
  mobs.flatMap(({ id }) => (instanceSpawns.get(id) ?? []).filter((spawn) => spawn.mapId === mapId).map((spawn) => createMobSpawn(id, spawn)));

const listObjectsOn = (mapId: number, { objectSpawns }: ClassicWorld): readonly PooledObject[] =>
  [...objectSpawns].flatMap(([objectId, spawns]) => spawns.filter((spawn) => spawn.mapId === mapId).map(({ x, y, z, poolId }) => ({ objectId, poolId, x, y, z })));

/** How many of each mob stand somewhere. */
const countSpawns = (spawns: readonly MobSpawn[]): ReadonlyMap<number, number> => {
  const counts = new Map<number, number>();
  for (const { mobId, count } of spawns) counts.set(mobId, (counts.get(mobId) ?? 0) + count);
  return counts;
};

/** The mobs with how many of each a run has. One that a script brings has no spawn, and counts at least once. */
const countMobs = (mobs: readonly Mob[], spawns: readonly MobSpawn[]): readonly CountedMob[] => {
  const counts = countSpawns(spawns);
  return mobs.map((mob) => ({ mob, count: roundTo(counts.get(mob.id) ?? 0, 2) || Math.max(1, mob.spawnCount) }));
};

/** The map that most of the mobs are on, or null when the 1.12 game knows none of them. */
const findMapId = (mobs: readonly Mob[], { creatures }: ClassicWorld): number | null => {
  const mapIds = mobs.flatMap(({ id }) => creatures.get(id)?.mapId ?? []);
  const [[mapId] = [null]] = [...Map.groupBy(mapIds, (id) => id)].toSorted(([, first], [, second]) => second.length - first.length);
  return mapId;
};

const draftMap = (name: string, mapId: number, mobs: readonly Mob[], world: ClassicWorld): DungeonDraft => {
  const mobSpawns = listMobSpawns(mobs, mapId, world);
  return { name, place: name, mapId, groupSize: null, mobs: countMobs(mobs, mobSpawns), mobSpawns, objects: listObjectsOn(mapId, world) };
};

/** A dungeon that is one run. */
const draftDungeon = (name: string, mobs: readonly Mob[], world: ClassicWorld): DungeonDraft => draftMap(name, findMapId(mobs, world) ?? -1, mobs, world);

/** The wing that most kinds of mob in an area are filed under. Kinds count, because the many Plague Ghouls of the undead side of
 *  Stratholme also roam the living one. */
const findAreaWing = (spawns: readonly MobSpawn[], filing: ReadonlyMap<number, string>): string | null => {
  const kinds = [...new Set(spawns.map(({ mobId }) => mobId))].flatMap((mobId) => filing.get(mobId) ?? []);
  const [[wing] = [null]] = [...Map.groupBy(kinds, (name) => name)].toSorted(([, first], [, second]) => second.length - first.length);
  return wing;
};

/** A place that is known to be in a wing. */
interface WingPlace {
  readonly place: Place;
  readonly wing: string;
}

const findClosestWing = (place: Place, [first, ...others]: readonly WingPlace[]): string | null => {
  if (!first) return null;
  const start = { wing: first.wing, gap: measureGap(first.place, place) };
  return others.reduce((best, other) => {
    const gap = measureGap(other.place, place);
    return gap < best.gap ? { wing: other.wing, gap } : best;
  }, start).wing;
};

/** A wing's share of the mobs and objects. A mob without a spawn is in the wing that it is filed under. */
const draftWing = ({ name, groupSize }: Wing, whole: DungeonDraft, filing: ReadonlyMap<number, string>, wingOf: ReadonlyMap<Place, string | null>): DungeonDraft => {
  const mobSpawns = whole.mobSpawns.filter((spawn) => wingOf.get(spawn) === name);
  const here = new Set(mobSpawns.map(({ mobId }) => mobId));
  const placed = new Set(whole.mobSpawns.map(({ mobId }) => mobId));
  const mobs = whole.mobs.map(({ mob }) => mob).filter(({ id }) => here.has(id) || (!placed.has(id) && filing.get(id) === name));
  return { ...whole, name, groupSize, mobs: countMobs(mobs, mobSpawns), mobSpawns, objects: whole.objects.filter((object) => wingOf.get(object) === name) };
};

/**
 * The wings of a dungeon. Spawns that are close to each other are one area, and an area without a filed mob goes to the closest
 * wing, as does every object.
 */
const draftWings = (place: string, { mapId, wings }: WingedDungeon, filing: ReadonlyMap<number, string>, mobs: readonly Mob[], world: ClassicWorld): readonly DungeonDraft[] => {
  const whole = draftMap(place, mapId, mobs, world);
  const areas = groupPlaces(whole.mobSpawns, WING_YARDS).map((area) => area.flatMap((index) => whole.mobSpawns[index] ?? []));
  const areaWings = new Map<Place, string | null>(areas.flatMap((area) => area.map((spawn) => [spawn, findAreaWing(area, filing)] as const)));
  const known = whole.mobSpawns.flatMap((spawn) => {
    const wing = areaWings.get(spawn);
    return wing ? [{ place: spawn, wing }] : [];
  });
  const wingOf = new Map([...whole.mobSpawns, ...whole.objects].map((spawn) => [spawn, areaWings.get(spawn) ?? findClosestWing(spawn, known)]));
  return wings.map((wing) => draftWing(wing, whole, filing, wingOf)).filter(({ mobSpawns }) => mobSpawns.length > 0);
};

export { draftDungeon, draftWings };
export type { CountedMob, DungeonDraft, PooledObject };
