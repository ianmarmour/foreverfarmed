// Finds the quickest rides from one place of a zone to others (Dijkstra's algorithm). A rider climbs and descends what a mount
// can, swims through deep water, and drops down a cliff only when the fall costs little enough health. Nothing leads back up.
import { type Queue, createQueue } from '../requests/queue.ts';
import { SQUARE_YARDS } from '../client/terrain.ts';
import type { MobCost } from './mob-cost.ts';
import { KINDS, STEEPEST, type ZoneFloors } from './zone-floors.ts';

/** What to search for. */
interface Trip {
  readonly from: number;
  readonly targets: ReadonlySet<number>;
  /** The most yards that the rider falls onto the ground. Deep water ends any fall. */
  readonly deepestFall: number;
}

/** What the way to a floor costs. */
interface RideCost {
  readonly rideYards: number;
  readonly swimYards: number;
  /** Seconds lost to mobs on the way, and the health of those that are fought. */
  readonly mobSeconds: number;
  readonly mobHealth: number;
}

interface Ride {
  /** What the way to each target in reach costs, the quickest first. */
  readonly costs: ReadonlyMap<number, RideCost>;
  /** The floor before each floor on the way there, or -1. The next ride writes over it. */
  readonly previous: Int32Array;
}

/** Everything that is known about each floor during a search. */
interface Track {
  readonly seconds: Float64Array;
  readonly rideYards: Float32Array;
  readonly swimYards: Float32Array;
  readonly mobSeconds: Float32Array;
  readonly mobHealth: Float32Array;
  /** Yards that the rider has been falling there. Steep steps down in a row are one fall. */
  readonly fallen: Float32Array;
  readonly previous: Int32Array;
  readonly isDone: Uint8Array;
  readonly queue: Queue;
  /** The floors that the search has reached. Only these are reset, as most searches see a small part of the zone. */
  readonly reached: number[];
}

/** Goes one step further, onto a floor some yards to the side, after a fall of some yards. */
type VisitFloor = (from: number, to: number, yards: number, fall: number) => void;

/** Yards a second on a mount, and swimming. */
const RIDE_SPEED = 11.2;
const SWIM_SPEED = 4.72;
/** Rides end this many yards of riding away. */
const LONGEST_RIDE = 600;
/** Steep ground, and a ledge, count as this many times as long, so that rides keep to comfortable ground. */
const STEEP_FACTOR = 1.3;
const LEDGE_FACTOR = 1.5;
/** A square with fewer squares around it to ride on than this is a ledge. */
const ROOMY = 6;

/** The rows down, the columns to the right, and the yards to the eight squares around one. */
const STEPS: readonly (readonly [down: number, right: number, yards: number])[] = [
  [-1, 0, SQUARE_YARDS],
  [1, 0, SQUARE_YARDS],
  [0, -1, SQUARE_YARDS],
  [0, 1, SQUARE_YARDS],
  [-1, -1, Math.SQRT2 * SQUARE_YARDS],
  [-1, 1, Math.SQRT2 * SQUARE_YARDS],
  [1, -1, Math.SQRT2 * SQUARE_YARDS],
  [1, 1, Math.SQRT2 * SQUARE_YARDS],
];

/** Marks the squares of the ground that are ledges. */
const findLedges = ({ grid: { rowCount, columnCount }, kinds }: ZoneFloors): Uint8Array => {
  const isLedge = new Uint8Array(kinds.length);
  for (let square = 0; square < rowCount * columnCount; square += 1) {
    if (kinds[square] === KINDS.water) continue;
    const [row, column] = [Math.floor(square / columnCount), square % columnCount];
    let roomyCount = 0;
    for (const [down, right] of STEPS) {
      if (row + down < 0 || column + right < 0 || row + down >= rowCount || column + right >= columnCount) continue;
      const kind = kinds[square + down * columnCount + right];
      if (kind !== KINDS.none && kind !== KINDS.cliff) roomyCount += 1;
    }
    if (roomyCount < ROOMY) isLedge[square] = 1;
  }
  return isLedge;
};

const createTrack = (floorCount: number): Track => ({
  seconds: new Float64Array(floorCount).fill(Infinity),
  rideYards: new Float32Array(floorCount),
  swimYards: new Float32Array(floorCount),
  mobSeconds: new Float32Array(floorCount),
  mobHealth: new Float32Array(floorCount),
  fallen: new Float32Array(floorCount),
  previous: new Int32Array(floorCount).fill(-1),
  isDone: new Uint8Array(floorCount),
  queue: createQueue(),
  reached: [],
});

const startTrack = (track: Track, from: number): void => {
  for (const floor of track.reached) {
    track.seconds[floor] = Infinity;
    track.previous[floor] = -1;
    track.isDone[floor] = 0;
  }
  track.reached.length = 0;
  track.queue.clear();
  track.seconds[from] = 0;
  for (const values of [track.rideYards, track.swimYards, track.mobSeconds, track.mobHealth, track.fallen]) values[from] = 0;
  track.reached.push(from);
  track.queue.push(from, 0);
};

const createVisit = ({ kinds, squares }: ZoneFloors, mobCost: MobCost, track: Track, isLedge: Uint8Array): VisitFloor => {
  const { seconds, rideYards, swimYards, mobSeconds, mobHealth, fallen, previous, queue, reached } = track;
  return (from, to, yards, fall) => {
    const [kind, square] = [kinds[to], squares[to] ?? 0];
    const isSwimming = kinds[from] === KINDS.water && kind === KINDS.water;
    const fight = yards * (mobCost.seconds[square] ?? 0);
    const travel = (yards / (isSwimming ? SWIM_SPEED : RIDE_SPEED)) * (kind === KINDS.steep ? STEEP_FACTOR : 1) * (isLedge[to] === 1 ? LEDGE_FACTOR : 1);
    const total = (seconds[from] ?? 0) + (travel + fight);
    if (total >= (seconds[to] ?? 0)) return;
    if (seconds[to] === Infinity) reached.push(to);
    seconds[to] = total;
    rideYards[to] = (rideYards[from] ?? 0) + (isSwimming ? 0 : yards);
    swimYards[to] = (swimYards[from] ?? 0) + (isSwimming ? yards : 0);
    mobSeconds[to] = (mobSeconds[from] ?? 0) + fight;
    mobHealth[to] = (mobHealth[from] ?? 0) + yards * (mobCost.health[square] ?? 0);
    fallen[to] = kind === KINDS.water ? 0 : fall;
    previous[to] = from;
    queue.push(to, total);
  };
};

/** Creates a function that visits every floor that a rider can go on to from a floor. */
const createSteps = ({ grid: { rowCount, columnCount, isHole }, kinds, heights, squares, isModel, firstFloors }: ZoneFloors, { fallen }: Track, visit: VisitFloor) => {
  const near: number[] = [];
  /** Lists the floors on a square that aren't behind rock. */
  const listNear = (from: number, fromSquare: number, square: number): void => {
    const canChange = isHole[fromSquare] === 1 || isHole[square] === 1;
    near.length = 0;
    if (kinds[square] !== KINDS.none && (canChange || isModel[square] === isModel[from])) near.push(square);
    if (!canChange && isModel[from] !== 1) return;
    for (let floor = firstFloors[square] ?? 0; floor < (firstFloors[square + 1] ?? 0); floor += 1) near.push(floor);
  };
  /** Finds the highest floor below a height, which is where a fall ends. */
  const findLanding = (height: number): number => {
    let landing = -1;
    for (const floor of near) if ((heights[floor] ?? 0) < height && (landing < 0 || (heights[floor] ?? 0) > (heights[landing] ?? 0))) landing = floor;
    return landing;
  };
  /** Whether someone can ride a slope between two floors. From a cliff there is only a way down onto better ground. */
  const canRide = (from: number, to: number, slope: number): boolean => {
    if (slope > STEEPEST || kinds[to] === KINDS.cliff) return false;
    return kinds[from] !== KINDS.cliff || slope <= 0;
  };
  return (from: number, deepestFall: number): void => {
    const [square, height] = [squares[from] ?? 0, heights[from] ?? 0];
    const [row, column] = [Math.floor(square / columnCount), square % columnCount];
    for (const [down, right, yards] of STEPS) {
      if (row + down < 0 || column + right < 0 || row + down >= rowCount || column + right >= columnCount) continue;
      listNear(from, square, square + down * columnCount + right);
      const landing = findLanding(height);
      for (const to of near) {
        const rise = (heights[to] ?? 0) - height;
        if (rise / yards >= -STEEPEST) {
          if (canRide(from, to, rise / yards)) visit(from, to, yards, 0);
          continue;
        }
        const fall = (fallen[from] ?? 0) - rise;
        if (to === landing && (kinds[to] === KINDS.water || fall <= deepestFall)) visit(from, to, yards, fall);
      }
    }
  };
};

/** Creates a rider for a zone, who can go on many trips. */
const createRider = (floors: ZoneFloors, mobCost: MobCost): ((trip: Trip) => Ride) => {
  const track = createTrack(floors.kinds.length);
  const visitNext = createSteps(floors, track, createVisit(floors, mobCost, track, findLedges(floors)));
  const { seconds, rideYards, swimYards, mobSeconds, mobHealth, isDone, previous, queue } = track;
  const readCost = (floor: number): RideCost => ({
    rideYards: rideYards[floor] ?? 0,
    swimYards: swimYards[floor] ?? 0,
    mobSeconds: mobSeconds[floor] ?? 0,
    mobHealth: mobHealth[floor] ?? 0,
  });
  return ({ from, targets, deepestFall }) => {
    const costs = new Map<number, RideCost>();
    startTrack(track, from);
    for (let floor = queue.pop(); floor !== null; floor = queue.pop()) {
      if (isDone[floor] === 1) continue;
      if ((seconds[floor] ?? 0) > LONGEST_RIDE / RIDE_SPEED) break;
      isDone[floor] = 1;
      if (floor !== from && targets.has(floor)) costs.set(floor, readCost(floor));
      visitNext(floor, deepestFall);
    }
    return { costs, previous };
  };
};

export { RIDE_SPEED, SWIM_SPEED, createRider };
export type { Ride, RideCost, Trip };
