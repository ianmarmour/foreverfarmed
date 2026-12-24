import { describe, expect, it } from 'vitest';
import { SQUARE_YARDS } from '../client/terrain.ts';
import { createSite } from '../nodes/samples.ts';
import { createAttacker, createTestZone } from '../testing/zone.ts';
import { createZonePaths } from './legs.ts';
import { zonePathsSchema } from './paths-file.ts';
import { createZoneFloors } from './zone-floors.ts';

/** A zone of 100 by 100 squares, with a cliff of 30 yards in the middle. */
const grid = createTestZone({
  rowCount: 100,
  columnCount: 100,
  findHeight: (_, column) => Math.max(-30, Math.min(0, (49 - column) * 30)),
});
const listSites = (...places: readonly (readonly [x: number, y: number])[]) => places.map(([x, y], index) => ({ index: index * 10, site: createSite(x, y, [1]) }));

describe('createZonePaths', () => {
  it('lists the ways from each site, the quickest first', () => {
    const { paths, lines } = createZonePaths({ floors: createZoneFloors(grid), sites: listSites([10.5, 20.5], [31.5, 20.5], [20.5, 20.5], [20.5, 20.5]), attackers: [] });
    const [closest, ...others] = paths.legs[0]?.get(20) ?? [];
    expect(closest).toEqual({ site: 30, rideYards: 0, swimYards: 0, line: closest?.line, mobSeconds: 0, mobHealth: 0 });
    expect(others.map(({ site, rideYards }) => [site, rideYards])).toEqual([[0, Math.round(10 * SQUARE_YARDS)], [10, Math.round(11 * SQUARE_YARDS)]]);
    expect(lines[others[0]?.line ?? -1]).toEqual([2050, 2050, 1050, 2050]);
  });

  it('drops down the cliff only where the fall is allowed', () => {
    const { paths } = createZonePaths({ floors: createZoneFloors(grid), sites: listSites([45, 50], [55, 50]), attackers: [] });
    expect(paths.falls).toEqual([0, 0.5, 0.9]);
    expect(paths.legs.map((legs) => [legs.get(0)?.length, legs.get(10)?.length])).toEqual([[0, 0], [1, 0], [1, 0]]);
  });

  it('counts the mobs on the way and at the sites', () => {
    const attackers = [createAttacker(20, 50, { level: 50 }), createAttacker(30, 50, { damagePerSecond: 9000 })];
    const { paths } = createZonePaths({ floors: createZoneFloors(grid), sites: listSites([10, 50], [20, 50], [30, 50]), attackers });
    expect(paths.fights).toEqual(new Map([[10, { health: 3500, isOverwhelming: false }], [20, { health: 3500, isOverwhelming: true }]]));
    expect(paths.legs[0]?.get(0)?.find(({ site }) => site === 10)?.mobSeconds).toBeGreaterThan(5);
  });
});

describe('zonePathsSchema', () => {
  it('stores the ways as short rows', () => {
    const attackers = [createAttacker(20, 50, { level: 50 })];
    const { paths } = createZonePaths({ floors: createZoneFloors(grid), sites: listSites([10, 50], [20, 50]), attackers });
    const stored = zonePathsSchema.encode(paths);
    expect(stored.fight).toEqual({ 10: [3500, 0] });
    expect(zonePathsSchema.parse(JSON.parse(JSON.stringify(stored)))).toEqual(paths);
    const quiet = zonePathsSchema.encode({ ...paths, legs: [new Map([[0, [{ site: 1, rideYards: 5, swimYards: 0, line: 0, mobSeconds: 0, mobHealth: 0 }]]])], fights: new Map() });
    expect(quiet).toEqual({ falls: [0, 0.5, 0.9], legs: [{ 0: [[1, 5, 0, 0]] }] });
  });
});
