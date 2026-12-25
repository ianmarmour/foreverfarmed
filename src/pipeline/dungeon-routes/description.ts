// Puts together what the route through a dungeon is worked out from.
import type { Dungeon, MobCount } from '../../schema/dungeon.ts';
import type { Mob } from '../../schema/mob.ts';
import { EVERY_RUN } from '../dungeons/kill-records.ts';
import type { MobSpawn, ObjectSpawn, Place, RunSpawns } from '../dungeons/places/spawn-file.ts';
import { roundTo } from '../round.ts';
import type { ClassicWorld } from '../sources/classic.ts';
import type { DungeonGuide, DungeonQuest } from '../sources/dungeon-guide.ts';
import { type KillShares, type KillSources, measureKillShares } from './kill-shares.ts';
import { CLOSED_DOORS, EARLIER_BOSSES, GATES, JUMPS, type KnownGate, type Point, SCRIPTED_PLACES } from './known-places.ts';
import type { Gate, MobRole, PlannedMob, RoutePlan } from './plan.ts';
import { type QuestPlaces, listQuestPlaces } from './quest-places.ts';

interface RouteSources extends KillSources {
  readonly mobs: ReadonlyMap<number, Mob>;
  readonly world: ClassicWorld;
  readonly findMobName: (mobId: number) => string;
  readonly readGuide: (place: string) => DungeonGuide & { readonly quests: readonly DungeonQuest[] };
}

interface DungeonDescription {
  readonly name: string;
  readonly mapId: number;
  readonly dungeon: Dungeon;
  readonly plan: RoutePlan;
  readonly questPlaces: readonly QuestPlaces[];
  /** The mobs that a run has whose places nobody knows. */
  readonly unplaced: readonly MobCount[];
  readonly objects: readonly ObjectSpawn[];
  readonly shares: KillShares;
  /** The mobs that the client may name in its order of the fights. One that a quest brings has no place in it. */
  readonly orderedIds: ReadonlySet<number>;
}

/** Groups go for a boss that is killed at least this often next to the ones that are killed the most. */
const GOAL_SHARE = 0.5;
/** Yards from a known place to a mob of a gate. */
const GATE_REACH = 12;
const HIGHEST_LEVEL = 60;
/** An elite has this many times the health of another mob of its level. */
const ELITE_HEALTH = 3;

const toPlace = ([x, y, z]: Point): Place => ({ x, y, z });

/** Finds where a script brings a mob, or null when nobody knows. */
const findScriptedPlace = (mobId: number, spawned: RunSpawns): Place | null => {
  const known = SCRIPTED_PLACES.get(mobId);
  if (known === undefined) return null;
  if (typeof known !== 'number') return toPlace(known);
  const leader = spawned.mobs.find((spawn) => spawn.mobId === known);
  return findScriptedPlace(known, spawned) ?? (leader ? { x: leader.x, y: leader.y, z: leader.z } : null);
};

/** Lists what stands in a dungeon from the start. A boss counts for as often as it is there. */
const listStanding = (dungeon: Dungeon, spawned: RunSpawns, { standing }: KillShares): readonly MobSpawn[] => {
  const counts = new Map(dungeon.mobs.map(({ mobId, count }) => [mobId, count]));
  const bossIds = new Set(dungeon.bossIds);
  return spawned.mobs
    .filter(({ mobId }) => !SCRIPTED_PLACES.has(mobId))
    .map((spawn) => {
      const share = Math.min(1, (counts.get(spawn.mobId) ?? 0) / (standing.get(spawn.mobId) ?? 0));
      return bossIds.has(spawn.mobId) ? { ...spawn, count: roundTo(spawn.count * share, 3) } : spawn;
    })
    .filter(({ count }) => count > 0);
};

const createGate = ({ bossId, mobIds, needed, near }: KnownGate, spawns: readonly MobSpawn[]): Gate => {
  const isNear = (spawn: MobSpawn): boolean => near.length === 0 || near.some(([x, y, z]) => Math.hypot(x - spawn.x, y - spawn.y, z - spawn.z) < GATE_REACH);
  return { bossId, needed, spawns: spawns.filter((spawn) => mobIds.includes(spawn.mobId) && isNear(spawn)) };
};

/** Decides what a group does about each kind of mob. */
const createRoles = (dungeon: Dungeon, { bossCorpses }: KillShares, corpses: KillSources['corpses']): ((mobId: number) => MobRole) => {
  const counts = new Map(dungeon.mobs.map(({ mobId, count }) => [mobId, count]));
  const bossIds = new Set(dungeon.bossIds);
  return (mobId) => {
    if (!bossIds.has(mobId)) return 'trash';
    if ((counts.get(mobId) ?? 0) < EVERY_RUN) return 'otherBoss';
    const looted = corpses.get(mobId);
    return looted === undefined || looted >= bossCorpses * GOAL_SHARE ? 'goal' : 'option';
  };
};

const createPlannedMob = (mobId: number, mob: Mob | undefined, highestLevel: number): Pick<PlannedMob, 'level' | 'health' | 'isWeak' | 'afterId'> => {
  const level = mob?.levels.high || highestLevel;
  const isElite = mob !== undefined && mob.rank !== 'normal';
  const health = mob?.health ?? (42 * level + 40) * (isElite ? ELITE_HEALTH : 1);
  return { level, health, isWeak: mob !== undefined && !isElite, afterId: EARLIER_BOSSES.get(mobId) ?? null };
};

const describeMobs = (mobIds: ReadonlySet<number>, dungeon: Dungeon, spawned: RunSpawns, shares: KillShares, { mobs, corpses }: RouteSources): ReadonlyMap<number, PlannedMob> => {
  const findRole = createRoles(dungeon, shares, corpses);
  const calmIds = new Set(spawned.calmIds);
  const describeMob = (mobId: number): PlannedMob => {
    const role = findRole(mobId);
    const usualKills = role === 'trash' ? (shares.standing.get(mobId) ?? 0) * shares.findShare(mobId) : 0;
    return { ...createPlannedMob(mobId, mobs.get(mobId), dungeon.levels.high), isCalm: calmIds.has(mobId), role, usualKills };
  };
  return new Map([...mobIds].map((mobId) => [mobId, describeMob(mobId)]));
};

const describeDungeon = (name: string, door: Point, sources: RouteSources): DungeonDescription => {
  const [dungeon, spawned] = [sources.dungeons[name], sources.spawns.runs[name]];
  if (!dungeon || !spawned) throw new Error(`Nothing is known about ${name}.`);
  const { bossIds, quests } = sources.readGuide(spawned.place);
  const shares = measureKillShares(name, sources);
  const spawns = listStanding(dungeon, spawned, shares);
  const brought = dungeon.mobs.filter(({ mobId }) => !shares.standing.has(mobId) || SCRIPTED_PLACES.has(mobId)).map((mob) => ({ mob, place: findScriptedPlace(mob.mobId, spawned) }));
  const scripted = brought.flatMap(({ mob, place }) => (place ? [{ ...mob, ...place, roams: null }] : []));
  const questPlaces = listQuestPlaces(name, quests, sources);
  const plan: RoutePlan = {
    door: toPlace(door),
    closedDoors: (CLOSED_DOORS.get(name) ?? []).map(({ at, yards }) => ({ place: toPlace(at), yards })),
    jumps: (JUMPS.get(name) ?? []).map(([from, to]) => ({ from: toPlace(from), to: toPlace(to) })),
    spawns,
    scripted,
    questPlaces: questPlaces.map(({ places }) => places),
    gates: GATES.filter((gate) => gate.dungeon === name).map((gate) => createGate(gate, spawns)),
    level: dungeon.levels.high || HIGHEST_LEVEL,
    mobs: describeMobs(new Set([...spawns, ...scripted].map(({ mobId }) => mobId)), dungeon, spawned, shares, sources),
  };
  const unplaced = brought.flatMap(({ mob, place }) => (place ? [] : [mob]));
  return { name, mapId: spawned.mapId, dungeon, plan, questPlaces, unplaced, objects: spawned.objects, shares, orderedIds: new Set([...shares.standing.keys(), ...bossIds]) };
};

export { describeDungeon };
export type { DungeonDescription, RouteSources };
