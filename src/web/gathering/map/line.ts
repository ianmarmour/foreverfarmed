// The line of a loop. Paths come from a grid of squares, so they turn in sharp steps until they are smoothed.

/** A place on the map of a zone, in hundredths of a percent of its width and height. */
interface LinePoint {
  readonly x: number;
  readonly y: number;
}

const SMOOTHING_ROUNDS = 3;

/** Leaves out the points of a line that are within `tolerance` of the line without them. */
const simplifyLine = (line: readonly LinePoint[], tolerance: number): readonly LinePoint[] => {
  const [first, last] = [line[0], line.at(-1)];
  if (!first || !last || line.length < 3) return line;
  const [width, height] = [last.x - first.x, last.y - first.y];
  const length = Math.hypot(width, height) || 1;
  const distances = line.slice(1, -1).map(({ x, y }) => Math.abs((x - first.x) * height - (y - first.y) * width) / length);
  const farthest = Math.max(...distances);
  if (farthest <= tolerance) return [first, last];
  const corner = distances.indexOf(farthest) + 1;
  return [...simplifyLine(line.slice(0, corner + 1), tolerance), ...simplifyLine(line.slice(corner), tolerance).slice(1)];
};

/** A point between two others, a quarter of the way from the first. */
const findQuarter = (from: LinePoint, to: LinePoint): LinePoint => ({ x: Math.round(0.75 * from.x + 0.25 * to.x), y: Math.round(0.75 * from.y + 0.25 * to.y) });

/** Cuts off each corner of a line. Its ends stay where they are. */
const cutCorners = (line: readonly LinePoint[]): readonly LinePoint[] => {
  if (line.length < 3) return line;
  const sides = line.slice(1).flatMap((point, index) => {
    const before = line[index] ?? point;
    return [findQuarter(before, point), findQuarter(point, before)];
  });
  return [...line.slice(0, 1), ...sides, ...line.slice(-1)];
};

/** Turns the corners of a line into curves. */
const smoothLine = (line: readonly LinePoint[]): readonly LinePoint[] =>
  Array.from({ length: SMOOTHING_ROUNDS }).reduce<readonly LinePoint[]>((smoothed) => cutCorners(smoothed), line);

export { simplifyLine, smoothLine };
export type { LinePoint };
