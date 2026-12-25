// What a route through a dungeon is worked out from.
import type { MobSpawn, Place } from '../dungeons/places/spawn-file.ts';
import type { ClosedDoor, Jump } from './floors/ledges.ts';

/**
 * What a group does about a mob. It goes for a `goal`, and takes an `option` along when it is close. The other bosses aren't
 * there in every run.
 */
type MobRole = 'goal' | 'option' | 'otherBoss' | 'trash';

/** A kind of mob in a dungeon. */
interface PlannedMob {
  readonly level: number;
  readonly health: number;
  /** Whether it attacks nobody. */
  readonly isCalm: boolean;
  /** Whether it is known to be no elite. */
  readonly isWeak: boolean;
  readonly role: MobRole;
  /** The boss that has to be dead before this one shows up or fights, or null. */
  readonly afterId: number | null;
  /** How many of it the runs on record kill on average. */
  readonly usualKills: number;
}

/** What has to be dead before a boss can be fought. */
interface Gate {
  readonly bossId: number;
  /** How many of the spawns have to die, or null for all of them. */
  readonly needed: number | null;
  readonly spawns: readonly MobSpawn[];
}

interface RoutePlan {
  /** Where a player stands after the entrance. */
  readonly door: Place;
  readonly closedDoors: readonly ClosedDoor[];
  readonly jumps: readonly Jump[];
  /** Everything that stands there from the start. */
  readonly spawns: readonly MobSpawn[];
  /** What a script brings. It notices nobody, and is fought where it comes. */
  readonly scripted: readonly MobSpawn[];
  /** For each quest stop, the places where it can be. */
  readonly questPlaces: readonly (readonly Place[])[];
  readonly gates: readonly Gate[];
  /** The level of the group. */
  readonly level: number;
  /** Every kind of mob, by its ID. */
  readonly mobs: ReadonlyMap<number, PlannedMob>;
}

const getMob = ({ mobs }: Pick<RoutePlan, 'mobs'>, mobId: number): PlannedMob => {
  const mob = mobs.get(mobId);
  if (!mob) throw new Error(`The plan has nothing about mob ${mobId}.`);
  return mob;
};

const isBoss = (plan: Pick<RoutePlan, 'mobs'>, mobId: number): boolean => getMob(plan, mobId).role !== 'trash';

export { getMob, isBoss };
export type { Gate, MobRole, PlannedMob, RoutePlan };
