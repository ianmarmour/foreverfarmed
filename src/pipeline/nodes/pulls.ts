// What comes along when a player farms a mob. The player fights at its spawn points, and mobs whose aggro radius reaches one
// of those join the fight. The page works out at the player's damage whether that is too much, and what it gives.
import { findAggroRadius } from '../../domain/aggro.ts';
import type { MapScale } from '../../domain/zone.ts';
import type { CrowdedSpawns, Fighter, Joiner, MobPulls, PullTable } from '../../schema/pull.ts';
import type { MapPoint, Spawns } from '../sources/npc.ts';
import { isOnMap } from './attackers.ts';
import type { OpenWorldMob } from './mobs.ts';

/** A mob that attacks, in yards from the corner of the zone map. */
interface PlacedAttacker extends MapPoint {
  readonly mobId: number;
  readonly radius: number;
}

/** Finds the attackers near a place in a zone. */
type AttackerFinder = (zoneId: number, place: MapPoint) => readonly PlacedAttacker[];

/** What the pulls are worked out from. */
interface PullSources {
  readonly mobs: readonly OpenWorldMob[];
  /** Where every mob stands, by mob ID. */
  readonly spawns: ReadonlyMap<number, Spawns>;
  readonly scales: ReadonlyMap<number, MapScale>;
  readonly isAttacking: (factionId: number, zoneId: number) => boolean;
}

/** Yards along a cell of the grid, which is more than any aggro radius. */
const CELL_SIZE = 25;
const NEIGHBORS = [-1, 0, 1];

const createCellKey = (zoneId: number, column: number, row: number): string => `${zoneId}/${column}/${row}`;
const findCell = ({ x, y }: MapPoint): readonly [column: number, row: number] => [Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE)];
const placeInYards = ({ x, y }: MapPoint, { across, down }: MapScale): MapPoint => ({ x: x * across, y: y * down });

/** Sorts the attackers into a grid, so that only those close by have to be checked. */
const createAttackerFinder = ({ mobs, scales, isAttacking }: PullSources): AttackerFinder => {
  const placed = mobs.flatMap(({ mobId, level, factionId, spawns }) =>
    [...spawns].flatMap(([zoneId, points]) => {
      const scale = scales.get(zoneId);
      if (!scale || !isAttacking(factionId, zoneId)) return [];
      return points.filter(isOnMap).map((point) => ({ ...placeInYards(point, scale), mobId, zoneId, radius: findAggroRadius(level) }));
    }),
  );
  const cells = Map.groupBy(placed, (attacker) => createCellKey(attacker.zoneId, ...findCell(attacker)));
  return (zoneId, place) => {
    const [column, row] = findCell(place);
    return NEIGHBORS.flatMap((right) => NEIGHBORS.flatMap((below) => cells.get(createCellKey(zoneId, column + right, row + below)) ?? []));
  };
};

/** The other mobs that join a fight, by their ID. */
const listJoiners = (mobId: number, place: MapPoint, attackers: readonly PlacedAttacker[]): readonly Joiner[] => {
  const joining = attackers.filter((other) => other.mobId !== mobId && Math.hypot(other.x - place.x, other.y - place.y) <= other.radius);
  return [...Map.groupBy(joining, (other) => other.mobId)].map(([otherId, same]) => ({ mobId: otherId, count: same.length })).toSorted((first, second) => first.mobId - second.mobId);
};

/** Groups the spawn points of a mob by what joins there, or returns null when nothing ever does. */
const describePulls = (mobId: number, spawns: Spawns, scales: ReadonlyMap<number, MapScale>, findAttackers: AttackerFinder): MobPulls | null => {
  let spawnCount = 0;
  const groups = new Map<string, CrowdedSpawns>();
  for (const [zoneId, points] of spawns) {
    const scale = scales.get(zoneId);
    if (!scale) continue;
    for (const point of points.filter(isOnMap)) {
      spawnCount += 1;
      const place = placeInYards(point, scale);
      const joiners = listJoiners(mobId, place, findAttackers(zoneId, place));
      if (joiners.length === 0) continue;
      const key = JSON.stringify(joiners);
      groups.set(key, { joiners, spawnCount: (groups.get(key)?.spawnCount ?? 0) + 1 });
    }
  }
  return groups.size > 0 ? { spawnCount, crowded: [...groups.values()].toSorted((first, second) => second.spawnCount - first.spawnCount) } : null;
};

const createPullTable = (sources: PullSources): PullTable => {
  const findAttackers = createAttackerFinder(sources);
  const pulls = new Map(
    [...sources.spawns].flatMap(([mobId, spawns]): (readonly [number, MobPulls])[] => {
      const ofMob = describePulls(mobId, spawns, sources.scales, findAttackers);
      return ofMob ? [[mobId, ofMob]] : [];
    }),
  );
  const joinerIds = new Set([...pulls.values()].flatMap(({ crowded }) => crowded.flatMap(({ joiners }) => joiners.map(({ mobId }) => mobId))));
  const fighters = sources.mobs
    .filter(({ mobId }) => joinerIds.has(mobId))
    .map(({ mobId, health, damagePerSecond, isElite }): readonly [number, Fighter] => [mobId, { health, damagePerSecond, isElite }]);
  return { fighters: new Map(fighters), pulls };
};

export { createPullTable };
export type { PullSources };
