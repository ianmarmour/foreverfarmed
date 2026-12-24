// Works out the ways between the sites of a zone: from each one to those that are the quickest to reach.
import type { NodeSite } from '../../schema/gathering.ts';
import type { Attacker } from '../nodes/attackers.ts';
import { roundTo } from '../round.ts';
import { type LineBook, type LinePoint, createLineBook } from './line.ts';
import { findSiteFight, measureMobCost } from './mob-cost.ts';
import type { SiteLeg, ZonePaths } from './paths-file.ts';
import { RIDE_SPEED, type Ride, createRider } from './rider.ts';
import { type ZoneFloors, findStand } from './zone-floors.ts';
import { type ZoneGrid, findGridPlace } from './zone-grid.ts';

/** A site and its index in the zone's `sites`. */
interface IndexedSite {
  readonly index: number;
  readonly site: NodeSite;
}

/** A site that can be reached. */
interface Stand {
  readonly index: number;
  /** The floor that its nodes are gathered from. */
  readonly floor: number;
}

/** What the paths of a zone are worked out from. */
interface PathsInput {
  readonly floors: ZoneFloors;
  readonly sites: readonly IndexedSite[];
  readonly attackers: readonly Attacker[];
}

/** The ways between the sites, and their lines. */
interface WorkedPaths {
  readonly paths: ZonePaths;
  readonly lines: LineBook['lines'];
}

/** The shares of health that a drop down a cliff may cost, one for each choice on the site. */
const FALLS = [0, 0.5, 0.9];
/** A fall of more yards than this costs some percent of the health for each yard more. */
const FREE_FALL = 14.57;
const PERCENT_PER_YARD = 1.8;
/** Each site keeps the ways to this many others. */
const KEPT_LEGS = 16;
/** Swimming a yard takes about as long as riding this many. */
const SWIM_WEIGHT = 2.4;

/** Finds the most yards of a fall that costs at most a share of the health. */
const findDeepestFall = (share: number): number => FREE_FALL + (share * 100) / PERCENT_PER_YARD;

/** Finds the middle of a square on the zone map. */
const findLinePoint = ({ rowCount, columnCount }: ZoneGrid, square: number): LinePoint => {
  const [row, column] = [Math.floor(square / columnCount), square % columnCount];
  return [Math.round(((column + 0.5) / columnCount) * 10_000), Math.round(((row + 0.5) / rowCount) * 10_000)];
};

const findStands = (floors: ZoneFloors, sites: readonly IndexedSite[]): readonly Stand[] =>
  sites.flatMap(({ index, site }) => {
    const place = findGridPlace(floors.grid, site);
    const square = { row: Math.min(floors.grid.rowCount - 1, Math.floor(place.row)), column: Math.min(floors.grid.columnCount - 1, Math.floor(place.column)) };
    const floor = findStand(floors, square, site.height);
    return floor === null ? [] : [{ index, floor }];
  });

/** Counts how long a way takes, in yards of riding. */
const measureLeg = ({ rideYards, swimYards, mobSeconds }: SiteLeg): number => rideYards + swimYards * SWIM_WEIGHT + mobSeconds * RIDE_SPEED;

const createZonePaths = ({ floors, sites, attackers }: PathsInput): WorkedPaths => {
  const { grid, squares } = floors;
  const stands = findStands(floors, sites);
  const sitesOf = Map.groupBy(stands, ({ floor }) => floor);
  const targets = new Set(sitesOf.keys());
  const ride = createRider(floors, measureMobCost(grid, attackers));
  const book = createLineBook();
  const addLine = ({ previous }: Ride, from: number, to: number): number => {
    const points: LinePoint[] = [];
    for (let floor = to; floor !== -1; floor = floor === from ? -1 : (previous[floor] ?? -1)) points.push(findLinePoint(grid, squares[floor] ?? 0));
    return book.add(points.reverse());
  };
  const listLegs = ({ index, floor: from }: Stand, deepestFall: number): readonly SiteLeg[] => {
    const trip = ride({ from, targets, deepestFall });
    const others = [...trip.costs].flatMap(([to, cost]) =>
      (sitesOf.get(to) ?? []).map((other) => ({
        to,
        leg: { site: other.index, rideYards: Math.round(cost.rideYards), swimYards: Math.round(cost.swimYards), line: 0, mobSeconds: roundTo(cost.mobSeconds, 1), mobHealth: Math.round(cost.mobHealth) },
      })),
    );
    const sharing = (sitesOf.get(from) ?? []).filter((other) => other.index !== index).map((other) => ({ to: from, leg: { site: other.index, rideYards: 0, swimYards: 0, line: 0, mobSeconds: 0, mobHealth: 0 } }));
    return [...others, ...sharing]
      .toSorted((first, second) => measureLeg(first.leg) - measureLeg(second.leg))
      .slice(0, KEPT_LEGS)
      .map(({ to, leg }) => ({ ...leg, line: addLine(trip, from, to) }));
  };
  const legs = FALLS.map((share) => new Map(stands.map((stand) => [stand.index, listLegs(stand, findDeepestFall(share))])));
  const fights = stands.flatMap(({ index, floor }) => {
    const fight = findSiteFight(grid, attackers, squares[floor] ?? 0);
    return fight ? [[index, fight] as const] : [];
  });
  return { paths: { falls: FALLS, legs, fights: new Map(fights) }, lines: book.lines };
};

export { createZonePaths };
export type { IndexedSite, PathsInput, WorkedPaths };
