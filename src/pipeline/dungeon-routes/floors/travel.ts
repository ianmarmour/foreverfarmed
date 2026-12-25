// Finds the quickest way over the floors of a dungeon (Dijkstra's algorithm).
import { createQueue } from '../../requests/queue.ts';
import { DROP_COUNT, type FloorGrid, NEIGHBOR_COUNT } from './floor-grid.ts';
import { SQUARE } from './surfaces.ts';

/** The quickest ways from one floor. */
interface Travel {
  /** Seconds to each floor, or `Infinity` for one that wasn't reached. */
  readonly seconds: Float32Array;
  /** The floor before each floor on the way there, or -1. */
  readonly previous: Int32Array;
}

/** What to search for. */
interface Journey {
  readonly from: number;
  /** The search ends when it has reached all of these. */
  readonly targets: Iterable<number>;
  /** The seconds that a step costs apart from walking, such as a fight with a mob that notices the group there. */
  readonly findExtra: (from: number, to: number) => number;
}

/** Yards a second on foot. */
const WALK_SPEED = 7;
/** A drop takes as long as this many yards. */
const DROP_YARDS = 6;
/** Fewer steps than this from a wall, a yard counts as more. This keeps ways off the walls. */
const WALL_STEPS = 3;

const findQuickest = ({ squares, neighbors, drops, edgeSteps }: FloorGrid, { from, targets, findExtra }: Journey): Travel => {
  const seconds = new Float32Array(squares.length).fill(Infinity);
  const previous = new Int32Array(squares.length).fill(-1);
  const isDone = new Uint8Array(squares.length);
  const left = new Set(targets);
  const queue = createQueue();
  const visit = (floor: number, next: number, yards: number): void => {
    if (next < 0) return;
    const steps = edgeSteps[next] ?? 0;
    const walk = (yards * (steps < WALL_STEPS ? 1.6 - steps * 0.2 : 1)) / WALK_SPEED;
    const total = Math.fround((seconds[floor] ?? 0) + walk + findExtra(floor, next));
    if (total >= (seconds[next] ?? 0)) return;
    seconds[next] = total;
    previous[next] = floor;
    queue.push(next, total);
  };
  seconds[from] = 0;
  queue.push(from, 0);
  for (let floor = queue.pop(); floor !== null; floor = queue.pop()) {
    if (isDone[floor] === 1) continue;
    isDone[floor] = 1;
    if (left.delete(floor) && left.size === 0) break;
    for (let direction = 0; direction < NEIGHBOR_COUNT; direction += 1) {
      visit(floor, neighbors[floor * NEIGHBOR_COUNT + direction] ?? -1, direction < NEIGHBOR_COUNT / 2 ? SQUARE : SQUARE * Math.SQRT2);
    }
    for (let direction = 0; direction < DROP_COUNT; direction += 1) visit(floor, drops[floor * DROP_COUNT + direction] ?? -1, DROP_YARDS);
  }
  return { seconds, previous };
};

/** Lists the floors from one to another, both included. */
const traceWay = ({ previous }: Travel, from: number, to: number): readonly number[] => {
  const way: number[] = [];
  for (let floor = to; floor !== from && floor >= 0; floor = previous[floor] ?? -1) way.push(floor);
  return [...way, from].reverse();
};

export { WALK_SPEED, findQuickest, traceWay };
export type { Travel };
