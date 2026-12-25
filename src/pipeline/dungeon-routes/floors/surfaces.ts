// Cuts the solid triangles of a dungeon along the lines of a grid, so that each square knows what is solid above it.
import { countTo } from '../../requests/batch.ts';
import type { Box } from '../../client/models.ts';
import type { Place } from '../../dungeons/places/spawn-file.ts';

/** The grid that lies over a dungeon. Rows run from north to south, and columns from west to east. */
interface GridFrame {
  /** Its north-west corner, in world yards. */
  readonly north: number;
  readonly west: number;
  readonly rowCount: number;
  readonly columnCount: number;
}

/** The pieces of all triangles, each inside one square. There can be millions, so each property is one long list. */
interface Slices {
  readonly count: number;
  readonly squares: Int32Array;
  readonly bottoms: Float32Array;
  readonly tops: Float32Array;
  /** Whether a character can stand on it. */
  readonly isWalkable: Uint8Array;
}

/** Collects slices, and makes room for more when needed. */
interface SliceList {
  readonly add: (square: number, bottom: number, top: number, isWalkable: boolean) => void;
  readonly finish: () => Slices;
}

/** The corners of a flat shape: x, y, and z after x, y, and z, where x counts rows and y counts columns. */
type Polygon = readonly number[];

/** The part of a polygon that lies in one row or in one column. */
interface Strip {
  readonly index: number;
  readonly polygon: Polygon;
}

/** Yards from one side of a square to the other. */
const SQUARE = 0.5;
/** Ground that is steeper than 52 degrees lets nobody stand on it. */
const STEEPEST = Math.cos((52 * Math.PI) / 180);
const FIRST_SIZE = 1 << 20;
const TRIANGLE_NUMBERS = 9;

const createSliceList = (): SliceList => {
  let count = 0;
  let squares = new Int32Array(FIRST_SIZE);
  let bottoms = new Float32Array(FIRST_SIZE);
  let tops = new Float32Array(FIRST_SIZE);
  let isWalkable = new Uint8Array(FIRST_SIZE);
  const grow = (): void => {
    const size = count * 2;
    const [oldSquares, oldBottoms, oldTops, oldWalkable] = [squares, bottoms, tops, isWalkable];
    squares = new Int32Array(size);
    bottoms = new Float32Array(size);
    tops = new Float32Array(size);
    isWalkable = new Uint8Array(size);
    squares.set(oldSquares);
    bottoms.set(oldBottoms);
    tops.set(oldTops);
    isWalkable.set(oldWalkable);
  };
  return {
    add: (square, bottom, top, canWalk) => {
      if (count === squares.length) grow();
      squares[count] = square;
      bottoms[count] = bottom;
      tops[count] = top;
      isWalkable[count] = Number(canWalk);
      count += 1;
    },
    finish: () => ({ count, squares, bottoms, tops, isWalkable }),
  };
};

/** Finds the least and the greatest x, y, or z of a polygon. */
const findRange = (polygon: Polygon, axis: number): readonly [least: number, greatest: number] => {
  let least = Infinity;
  let greatest = -Infinity;
  for (let index = axis; index < polygon.length; index += 3) {
    const value = polygon[index] ?? 0;
    if (value < least) least = value;
    if (value > greatest) greatest = value;
  }
  return [least, greatest];
};

/** Cuts a polygon along a line, and keeps what is below the line or what is above it. */
const cutPolygon = (polygon: Polygon, axis: number, line: number, keepsBelow: boolean): Polygon => {
  const kept: number[] = [];
  for (let index = 0; index < polygon.length; index += 3) {
    const next = (index + 3) % polygon.length;
    const distance = (polygon[index + axis] ?? 0) - line;
    const nextDistance = (polygon[next + axis] ?? 0) - line;
    const isInside = keepsBelow ? distance <= 0 : distance >= 0;
    const isNextInside = keepsBelow ? nextDistance <= 0 : nextDistance >= 0;
    if (isInside) kept.push(polygon[index] ?? 0, polygon[index + 1] ?? 0, polygon[index + 2] ?? 0);
    if (isInside === isNextInside) continue;
    const share = distance / (distance - nextDistance);
    for (let offset = 0; offset < 3; offset += 1) {
      const value = polygon[index + offset] ?? 0;
      kept.push(value + ((polygon[next + offset] ?? 0) - value) * share);
    }
  }
  return kept;
};

/** Cuts a polygon into strips that are one square wide. */
const cutStrips = (polygon: Polygon, axis: number, stripCount: number): readonly Strip[] => {
  const [least, greatest] = findRange(polygon, axis);
  const first = Math.max(0, Math.floor(least));
  const last = Math.min(stripCount - 1, Math.floor(greatest));
  if (first === last) return [{ index: first, polygon }];
  return countTo(last - first + 1)
    .map((position) => ({ index: first + position, polygon: cutPolygon(cutPolygon(polygon, axis, first + position, false), axis, first + position + 1, true) }))
    .filter((strip) => strip.polygon.length >= TRIANGLE_NUMBERS);
};

const readCorner = (triangles: Float32Array, offset: number): Place => ({ x: triangles[offset] ?? 0, y: triangles[offset + 1] ?? 0, z: triangles[offset + 2] ?? 0 });

const isOutside = ([first, second, third]: readonly [Place, Place, Place], box: Box): boolean =>
  Math.max(first.x, second.x, third.x) < box.south ||
  Math.min(first.x, second.x, third.x) > box.north ||
  Math.max(first.y, second.y, third.y) < box.east ||
  Math.min(first.y, second.y, third.y) > box.west ||
  Math.max(first.z, second.z, third.z) < box.bottom ||
  Math.min(first.z, second.z, third.z) > box.top;

/** Measures how much a triangle faces up: 1 for level ground, 0 for a wall. Gives null for a triangle without a surface. */
const measureUpwardness = ([first, second, third]: readonly [Place, Place, Place]): number | null => {
  const [ax, ay, az] = [second.x - first.x, second.y - first.y, second.z - first.z];
  const [bx, by, bz] = [third.x - first.x, third.y - first.y, third.z - first.z];
  const [x, y, z] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
  const length = Math.hypot(x, y, z);
  return length < 1e-9 ? null : z / length;
};

/** Cuts all triangles, nine numbers each in world yards, that reach into a box. */
const cutSurfaces = (solids: readonly Float32Array[], box: Box, { north, west, rowCount, columnCount }: GridFrame): Slices => {
  const slices = createSliceList();
  for (const triangles of solids) {
    for (let offset = 0; offset + TRIANGLE_NUMBERS <= triangles.length; offset += TRIANGLE_NUMBERS) {
      const corners = [readCorner(triangles, offset), readCorner(triangles, offset + 3), readCorner(triangles, offset + 6)] as const;
      const upwardness = isOutside(corners, box) ? null : measureUpwardness(corners);
      if (upwardness === null) continue;
      const onGrid = corners.flatMap(({ x, y, z }) => [(north - x) / SQUARE, (west - y) / SQUARE, z]);
      for (const row of cutStrips(onGrid, 0, rowCount)) {
        for (const { index, polygon } of cutStrips(row.polygon, 1, columnCount)) {
          slices.add(row.index * columnCount + index, ...findRange(polygon, 2), upwardness >= STEEPEST);
        }
      }
    }
  }
  return slices.finish();
};

export { SQUARE, cutSurfaces };
export type { GridFrame, Slices };
