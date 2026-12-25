import { describe, expect, it } from 'vitest';
import { type SpawnFacts, describeAllSpawns } from './spawn-facts.ts';
import type { OccupiedPoint } from './spawn-points.ts';

const WOLF = 6;

const createPoint = (x: number, changes: Partial<OccupiedPoint> = {}): OccupiedPoint => ({
  pointId: x,
  creatureId: WOLF,
  place: { mapId: 0, x, y: 0, z: 0 },
  respawnSeconds: [300, 300],
  wanderYards: 0,
  movementId: 0,
  occupants: [{ creatureId: WOLF, share: 1 }],
  upShare: 1,
  ...changes,
});

const describeWolf = (points: readonly OccupiedPoint[], eventPointIds: readonly number[] = []): SpawnFacts | undefined => describeAllSpawns(points, new Set(eventPointIds)).get(WOLF);

describe('describeAllSpawns', () => {
  it('counts the points, and how many are up at once', () => {
    expect(describeWolf([createPoint(0), createPoint(10, { upShare: 0.5 }), createPoint(20, { occupants: [{ creatureId: WOLF, share: 0.25 }] })])).toMatchObject({ spawnCount: 3, spawnsUp: 1.75 });
  });

  it('averages the respawn by the kills that it allows', () => {
    expect(describeWolf([createPoint(0, { respawnSeconds: [100, 100] }), createPoint(10, { respawnSeconds: [200, 400] })])?.respawnSeconds).toBe(150);
  });

  it('measures the usual way to the next point on the same map', () => {
    const points = [createPoint(0), createPoint(10), createPoint(24), createPoint(25, { place: { mapId: 1, x: 25, y: 0, z: 0 } })];
    expect(describeWolf(points)?.gap).toBe(10);
  });

  it('has no gap for a single point, or for points on the same spot', () => {
    expect(describeWolf([createPoint(0), createPoint(0.2)])?.gap).toBeNull();
  });

  it('finds the map with most of the points', () => {
    const place = { mapId: 1, x: 0, y: 0, z: 0 };
    expect(describeWolf([createPoint(0), createPoint(1, { place }), createPoint(2, { place })])?.mapId).toBe(1);
  });

  it('tells a creature of a world event by all of its points', () => {
    const points = [createPoint(0), createPoint(10)];
    expect(describeWolf(points, [0])?.isEventOnly).toBe(false);
    expect(describeWolf(points, [0, 10])?.isEventOnly).toBe(true);
  });
});
