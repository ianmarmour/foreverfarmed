// Sums up the spawn points of each creature: how many there are, how soon they come back, and how far apart they are.
import { findMedian } from '../../domain/statistics.ts';
import { roundTo } from '../round.ts';
import type { ClassicCreature } from '../sources/classic.ts';
import type { OccupiedPoint } from './spawn-points.ts';
import type { Place } from './tables.ts';

/** What a creature's spawn points say about it. */
type SpawnFacts = Pick<ClassicCreature, 'spawnCount' | 'respawnSeconds' | 'spawnsUp' | 'gap' | 'isEventOnly' | 'mapId'>;

/** One point of a creature, and the part of the time that it stands there. */
interface CreaturePoint {
  readonly point: OccupiedPoint;
  readonly share: number;
}

const NO_SPAWNS: SpawnFacts = { spawnCount: 0, respawnSeconds: null, spawnsUp: null, gap: null, isEventOnly: false, mapId: null };
/** This many points tell the usual distance, so a creature with more is measured from some of them. */
const MEASURED_POINTS = 400;
/** Points closer than this many yards are the same spot. */
const SAME_SPOT = 0.5;

/** Averages the respawn so that `spawnsUp * 3600 / respawnSeconds` is the kills in an hour that all points allow. */
const measureRespawn = (points: readonly CreaturePoint[]): Pick<SpawnFacts, 'respawnSeconds' | 'spawnsUp'> => {
  let up = 0;
  let killsPerHour = 0;
  for (const { point, share } of points) {
    const [least, most] = point.respawnSeconds;
    up += share;
    killsPerHour += (share * 3600) / Math.max(1, (least + Math.max(most, least)) / 2);
  }
  return up > 0 && killsPerHour > 0 ? { respawnSeconds: Math.round((up * 3600) / killsPerHour), spawnsUp: roundTo(up, 2) } : { respawnSeconds: null, spawnsUp: null };
};

const findNearest = (from: Place, places: readonly Place[]): number => {
  let nearest = Infinity;
  for (const { mapId, x, y } of places) {
    if (mapId !== from.mapId) continue;
    const yards = Math.hypot(x - from.x, y - from.y);
    if (yards > SAME_SPOT && yards < nearest) nearest = yards;
  }
  return nearest;
};

/** The usual yards from a point to the nearest other one. */
const measureGap = (places: readonly Place[]): number | null => {
  const step = Math.max(1, Math.floor(places.length / MEASURED_POINTS));
  const measured = places.filter((_, index) => index % step === 0).map((place) => findNearest(place, places));
  const gap = findMedian(measured.filter((yards) => yards < Infinity));
  return gap === null ? null : Math.round(gap);
};

/** The map with the most of its points. */
const findMainMap = (places: readonly Place[]): number | null => {
  const [first] = [...Map.groupBy(places, ({ mapId }) => mapId)].toSorted(([, some], [, others]) => others.length - some.length);
  return first?.[0] ?? null;
};

const describeSpawns = (points: readonly CreaturePoint[], eventPointIds: ReadonlySet<number>): SpawnFacts => {
  const places = points.map(({ point }) => point.place);
  return {
    ...measureRespawn(points),
    spawnCount: points.length,
    gap: measureGap(places),
    isEventOnly: points.every(({ point }) => eventPointIds.has(point.pointId)),
    mapId: findMainMap(places),
  };
};

/** Works out the facts of every creature that has a spawn point, by the creature's ID. */
const describeAllSpawns = (points: readonly OccupiedPoint[], eventPointIds: ReadonlySet<number>): ReadonlyMap<number, SpawnFacts> => {
  const byCreature = Map.groupBy(points.flatMap((point) => point.occupants.map(({ creatureId, share }) => ({ creatureId, point, share: point.upShare * share }))), ({ creatureId }) => creatureId);
  return new Map([...byCreature].map(([creatureId, list]) => [creatureId, describeSpawns(list, eventPointIds)]));
};

export { NO_SPAWNS, describeAllSpawns };
export type { SpawnFacts };
