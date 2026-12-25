// Tells how the creatures inside dungeons and raids move about when nobody is near.
import type { InstanceSpawn } from '../sources/classic.ts';
import type { Dump } from './dump.ts';
import { type PathCorner, type SpawnPoint, TABLES } from './tables.ts';

/** How a creature moves: up to so many yards from its spot, or along a path. */
type Roams = NonNullable<InstanceSpawn['roams']>;

const WANDERS = 1;
const WALKS_PATH = 2;
/** The flag of a creature that follows its leader. */
const FOLLOWS = 512;

const createPath = (corners: readonly PathCorner[]): Roams => corners.toSorted((first, second) => first.order - second.order).flatMap(({ corner }) => corner.map(Math.round));

const groupCorners = (corners: readonly PathCorner[]): ReadonlyMap<number, readonly PathCorner[]> => Map.groupBy(corners.filter(({ pathId }) => pathId === 0), ({ ownerId }) => ownerId);

/** Returns a function that finds the path of a point: its own, that of its kind of creature, or that of its group. */
const createPathFinder = (dump: Dump): ((point: SpawnPoint) => readonly PathCorner[]) => {
  const pointPaths = groupCorners(dump.getRows(TABLES.pointPaths));
  const creaturePaths = groupCorners(dump.getRows(TABLES.creaturePaths));
  const sharedPaths = groupCorners(dump.getRows(TABLES.sharedPaths));
  const formations = new Map(dump.getRows(TABLES.formations).filter(({ movementId }) => movementId === WALKS_PATH).map(({ groupId, pathId }) => [groupId, pathId]));
  const pathOf = new Map(dump.getRows(TABLES.groupPoints).flatMap(([pointId, groupId]): [number, number][] => {
    const pathId = formations.get(groupId);
    return pathId === undefined ? [] : [[pointId, pathId]];
  }));
  return ({ pointId, creatureId, movementId }) => {
    if (movementId === WALKS_PATH) return pointPaths.get(pointId) ?? creaturePaths.get(creatureId) ?? [];
    return sharedPaths.get(pathOf.get(pointId) ?? 0) ?? [];
  };
};

/** Finds how the creatures of these points move, by the point's ID. Those that stand still are left out. */
const findMovements = (dump: Dump, points: readonly SpawnPoint[]): ReadonlyMap<number, Roams> => {
  const findPath = createPathFinder(dump);
  const movements = new Map<number, Roams>();
  for (const point of points) {
    const path = findPath(point);
    if (path.length > 1) movements.set(point.pointId, createPath(path));
    else if (point.movementId === WANDERS && point.wanderYards > 0) movements.set(point.pointId, Math.round(point.wanderYards));
  }
  const pointIds = new Set(points.map(({ pointId }) => pointId));
  for (const { pointId, leaderId, flags } of dump.getRows(TABLES.leaders)) {
    const path = movements.get(leaderId);
    if ((flags & FOLLOWS) !== 0 && pointIds.has(pointId) && Array.isArray(path)) movements.set(pointId, path);
  }
  return movements;
};

export { findMovements };
export type { Roams };
