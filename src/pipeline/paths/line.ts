// The lines of the ways between sites, cut down to their corners.

/** A place on the zone map, in hundredths of a percent. */
type LinePoint = readonly [x: number, y: number];

/** Collects lines. Two ways with the same line share it. */
interface LineBook {
  /** Every line as x and y in turn. */
  readonly lines: readonly (readonly number[])[];
  /** Adds a line, and returns its index. */
  readonly add: (points: readonly LinePoint[]) => number;
}

/** A simplified line stays this close to the real one, in hundredths of a percent of the map. */
const TOLERANCE = 4;

/** Leaves out the points that are close to a straight line between two others (the Douglas-Peucker algorithm). */
const simplifyLine = (points: readonly LinePoint[]): readonly LinePoint[] => {
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last || points.length < 3) return points;
  const [across, down] = [last[0] - first[0], last[1] - first[1]];
  const length = Math.hypot(across, down) || 1;
  let [farthest, most] = [0, TOLERANCE];
  for (const [index, [x, y]] of points.entries()) {
    const distance = Math.abs(across * (first[1] - y) - (first[0] - x) * down) / length;
    if (distance > most) [farthest, most] = [index, distance];
  }
  if (farthest === 0) return [first, last];
  return [...simplifyLine(points.slice(0, farthest + 1)).slice(0, -1), ...simplifyLine(points.slice(farthest))];
};

const createLineBook = (): LineBook => {
  const lines: (readonly number[])[] = [];
  const indexes = new Map<string, number>();
  const add = (points: readonly LinePoint[]): number => {
    const line = simplifyLine(points).flat();
    const key = line.join(',');
    const index = indexes.get(key) ?? lines.length;
    if (index === lines.length) lines.push(line);
    indexes.set(key, index);
    return index;
  };
  return { lines, add };
};

export { createLineBook, simplifyLine };
export type { LineBook, LinePoint };
