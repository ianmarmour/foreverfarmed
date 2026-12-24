// The typical health of a dungeon's mobs, for the ones that nobody has measured yet.
import { findMedian } from '../../domain/statistics.ts';
import type { Mob } from '../../schema/mob.ts';
import type { ClassicWorld } from '../sources/classic.ts';
import { type Counts, getCount } from './kill-records.ts';

/** A kind of mob in a dungeon. */
type HealthKind = 'normal' | 'elite' | 'boss';

/** Finds the typical health of a kind of mob at a level, or 0 when there is none close to it. */
type FindHealth = (level: number, kind: HealthKind) => number;

/** Mobs up to this many levels away count. */
const LEVELS = 3;
/** A dungeon has at least this many of a mob that isn't a boss. */
const MANY = 3;

/** The kind of a mob by its rank in the 1.12 game and how many a dungeon has, or null when that doesn't tell. */
const findKind = (rank: number, standing: number): HealthKind | null => {
  if (rank === 0) return standing >= MANY ? 'normal' : null;
  if (rank !== 1) return null;
  if (standing === 1) return 'boss';
  return standing >= MANY ? 'elite' : null;
};

const createHealthTable = (mobs: readonly Mob[], { creatures }: ClassicWorld, standing: Counts): FindHealth => {
  const samples = mobs
    .filter(({ placeKind }) => placeKind === 'dungeon')
    .flatMap(({ id }) => {
      const creature = creatures.get(id);
      const kind = creature ? findKind(creature.rank, getCount(standing, id)) : null;
      return creature?.health && creature.level > 0 && kind ? [{ kind, level: creature.level, health: creature.health }] : [];
    });
  return (level, kind) => findMedian(samples.filter((sample) => sample.kind === kind && Math.abs(sample.level - level) <= LEVELS).map(({ health }) => health)) ?? 0;
};

export { createHealthTable };
export type { FindHealth };
