// Tells which creatures stand at each spawn point of the 1.12 game, and how much of the time.
import { sumBy } from '../../domain/statistics.ts';
import type { Dump } from './dump.ts';
import { type GroupMember, type SpawnPoint, TABLES } from './tables.ts';

/** A creature that can stand at a point, and the part of the time that it is this one. */
interface Occupant {
  readonly creatureId: number;
  readonly share: number;
}

/** A spawn point and what is there. */
interface OccupiedPoint extends SpawnPoint {
  readonly occupants: readonly Occupant[];
  /** The part of the time that the point is in use. A pool or a group can keep only some of its points in use at once. */
  readonly upShare: number;
}

/** Splits a group's points between its members. Some have a chance or limits, and the others are equally likely. */
const shareGroup = (members: readonly GroupMember[], pointCount: number): readonly Occupant[] => {
  const listed = sumBy(members, ({ percent }) => percent) / 100;
  const evenCount = members.filter(({ percent }) => percent === 0).length;
  const shares = members.map(({ percent, least, most }) => {
    const share = percent ? percent / 100 / Math.max(1, listed) : Math.max(0, 1 - listed) / evenCount;
    return Math.max(least / pointCount, Math.min(share, most ? most / pointCount : 1));
  });
  // What the limits leave over goes to the members without one.
  const left = Math.max(0, 1 - sumBy(shares, (share) => share));
  const openCount = members.filter(({ most }) => most === 0).length;
  return members.map(({ creatureId, most }, index) => ({ creatureId, share: (shares[index] ?? 0) + (most === 0 ? left / openCount : 0) }));
};

/** Returns a function that lists the creatures of a point. */
const createOccupantFinder = (dump: Dump): ((point: SpawnPoint) => readonly Occupant[]) => {
  const choices = Map.groupBy(dump.getRows(TABLES.pointCreatures), ([pointId]) => pointId);
  const creatureGroups = new Set(dump.getRows(TABLES.groups).filter(({ isForCreatures }) => isForCreatures).map(({ groupId }) => groupId));
  const groupPoints = dump.getRows(TABLES.groupPoints).filter(([, groupId]) => creatureGroups.has(groupId));
  const groupOf = new Map(groupPoints);
  const pointsOf = Map.groupBy(groupPoints, ([, groupId]) => groupId);
  const members = Map.groupBy(dump.getRows(TABLES.groupMembers).filter(({ groupId }) => creatureGroups.has(groupId)), ({ groupId }) => groupId);
  const sharesOf = new Map([...members].map(([groupId, list]) => [groupId, shareGroup(list, pointsOf.get(groupId)?.length ?? 1)]));
  return ({ pointId, creatureId }) => {
    if (creatureId) return [{ creatureId, share: 1 }];
    const own = choices.get(pointId);
    if (own) return own.map(([, choice]) => ({ creatureId: choice, share: 1 / own.length }));
    return sharesOf.get(groupOf.get(pointId) ?? 0) ?? [];
  };
};

/** Lists the points that a group or a pool keeps only some of in use, such as the five spots of one rare. */
const listLimitedPoints = (dump: Dump, points: readonly SpawnPoint[]): readonly { readonly limit: number; readonly pointIds: readonly number[] }[] => {
  const groupLimits = new Map(dump.getRows(TABLES.groups).filter(({ isForCreatures }) => isForCreatures).map(({ groupId, limit }) => [groupId, limit]));
  const groups = [...Map.groupBy(dump.getRows(TABLES.groupPoints), ([, groupId]) => groupId)].map(([groupId, links]) => ({ limit: groupLimits.get(groupId) ?? 0, pointIds: links.map(([pointId]) => pointId) }));
  // A pool lists spawn points, or creatures with all of their points.
  const pointsOf = Map.groupBy(points, ({ creatureId }) => creatureId);
  const listed = dump.getRows(TABLES.pointPools).map(([pointId, poolId]) => ({ poolId, pointIds: [pointId] }));
  const byCreature = dump.getRows(TABLES.creaturePools).map(([creatureId, poolId]) => ({ poolId, pointIds: (pointsOf.get(creatureId) ?? []).map(({ pointId }) => pointId) }));
  const poolLimits = new Map(dump.getRows(TABLES.poolLimits));
  const pools = [...Map.groupBy([...listed, ...byCreature], ({ poolId }) => poolId)].map(([poolId, parts]) => ({ limit: poolLimits.get(poolId) ?? 0, pointIds: parts.flatMap(({ pointIds }) => pointIds) }));
  return [...groups, ...pools].filter(({ limit, pointIds }) => limit > 0 && pointIds.length > 0);
};

const listSpawnPoints = (dump: Dump): readonly OccupiedPoint[] => {
  const points = dump.getRows(TABLES.spawnPoints);
  const findOccupants = createOccupantFinder(dump);
  const upShares = new Map<number, number>();
  for (const { limit, pointIds } of listLimitedPoints(dump, points)) {
    for (const pointId of pointIds) upShares.set(pointId, Math.min(upShares.get(pointId) ?? 1, limit / pointIds.length));
  }
  return points.map((point) => ({ ...point, occupants: findOccupants(point), upShare: upShares.get(point.pointId) ?? 1 }));
};

export { listSpawnPoints };
export type { Occupant, OccupiedPoint };
