// The floors of caves, mines, and buildings on the grid of a zone. A model's floor close to the ground is the ground, and one
// at a hole in the ground is the mouth of a cave. All others are floors of their own, above or below the ground.
import { countTo } from '../requests/batch.ts';
import { SQUARE_YARDS } from '../client/terrain.ts';
import { type GridPlace, type ZoneGrid, findGridCorner } from './zone-grid.ts';

/** A floor of a model on one square. */
interface ModelFloor {
  readonly height: number;
  /** Yards up for each yard to the side. */
  readonly slope: number;
}

/** The floors of a zone's models by square. */
interface ModelFloors {
  /** The floors that stand in for the ground at a hole. */
  readonly mouths: ReadonlyMap<number, ModelFloor>;
  /** All other floors, from the lowest to the highest. */
  readonly floors: ReadonlyMap<number, readonly ModelFloor[]>;
}

/** A triangle of a floor, seen from above. */
interface FloorTriangle {
  readonly slope: number;
  /** The rows and columns that it reaches over. */
  readonly first: GridPlace;
  readonly last: GridPlace;
  /** Finds the height of the triangle at a place, or null beside it. */
  readonly findHeight: (x: number, y: number) => number | null;
}

/** What is steeper is a wall. */
const STEEPEST = Math.tan((60 * Math.PI) / 180);
/** Heights this close to each other on a square are one floor, in yards. */
const SAME_FLOOR = 1.5;
/** A floor this close to the ground is the ground, and one this close to a hole is the mouth of a cave. */
const GROUND_YARDS = 2.5;
const MOUTH_YARDS = 8;
/** The places of a square where a triangle is looked for. A narrow tunnel may miss the middle. */
const SAMPLES: readonly GridPlace[] = [
  { row: 0.5, column: 0.5 },
  { row: 0.25, column: 0.25 },
  { row: 0.25, column: 0.75 },
  { row: 0.75, column: 0.25 },
  { row: 0.75, column: 0.75 },
];

/** Reads a triangle, or returns null for a wall, a ceiling, or one outside the grid. */
const readTriangle = ({ rowCount, columnCount }: ZoneGrid, corner: GridPlace, solid: Float32Array, start: number): FloorTriangle | null => {
  const readAt = (index: number): number => solid[start + index] ?? 0;
  const [ax, ay, az, bx, by, bz, cx, cy, cz] = [readAt(0), readAt(1), readAt(2), readAt(3), readAt(4), readAt(5), readAt(6), readAt(7), readAt(8)];
  const up = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (up <= 0) return null;
  const slope = Math.hypot((by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az)) / up;
  const size = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (slope > STEEPEST || Math.abs(size) < 1e-9) return null;
  const first = { row: Math.max(0, corner.row - Math.ceil(Math.max(ax, bx, cx) / SQUARE_YARDS)), column: Math.max(0, corner.column - Math.ceil(Math.max(ay, by, cy) / SQUARE_YARDS)) };
  const last = {
    row: Math.min(rowCount - 1, corner.row - Math.floor(Math.min(ax, bx, cx) / SQUARE_YARDS)),
    column: Math.min(columnCount - 1, corner.column - Math.floor(Math.min(ay, by, cy) / SQUARE_YARDS)),
  };
  const findHeight = (x: number, y: number): number | null => {
    const ofFirst = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / size;
    const ofSecond = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / size;
    const ofThird = 1 - ofFirst - ofSecond;
    return ofFirst < 0 || ofSecond < 0 || ofThird < 0 ? null : ofFirst * az + ofSecond * bz + ofThird * cz;
  };
  return { slope, first, last, findHeight };
};

/** Finds every place where a square meets a floor. */
const sampleFloors = (grid: ZoneGrid, solids: Iterable<Float32Array>): ReadonlyMap<number, readonly ModelFloor[]> => {
  const corner = findGridCorner(grid.box);
  const found = new Map<number, ModelFloor[]>();
  const addSamples = ({ slope, findHeight }: FloorTriangle, row: number, column: number): void => {
    for (const sample of SAMPLES) {
      const height = findHeight((corner.row - row - sample.row) * SQUARE_YARDS, (corner.column - column - sample.column) * SQUARE_YARDS);
      if (height === null) continue;
      const square = row * grid.columnCount + column;
      const floors = found.get(square);
      if (floors) floors.push({ height, slope });
      else found.set(square, [{ height, slope }]);
    }
  };
  for (const solid of solids) {
    for (const index of countTo(Math.floor(solid.length / 9))) {
      const triangle = readTriangle(grid, corner, solid, index * 9);
      if (!triangle) continue;
      for (let { row } = triangle.first; row <= triangle.last.row; row += 1) {
        for (let { column } = triangle.first; column <= triangle.last.column; column += 1) addSamples(triangle, row, column);
      }
    }
  }
  return found;
};

/** Joins the samples that belong to one floor: its highest point, and the least steep part. */
const joinSamples = (samples: readonly ModelFloor[]): readonly ModelFloor[] => {
  const floors: ModelFloor[] = [];
  for (const sample of samples.toSorted((first, second) => first.height - second.height)) {
    const below = floors.at(-1);
    if (below && sample.height - below.height <= SAME_FLOOR) floors[floors.length - 1] = { height: sample.height, slope: Math.min(below.slope, sample.slope) };
    else floors.push(sample);
  }
  return floors;
};

/** Finds the floor that is the closest to the ground that is missing at a hole. */
const findMouth = (floors: readonly ModelFloor[], ground: number): ModelFloor | null => {
  const measureGap = ({ height }: ModelFloor): number => Math.abs(height - ground);
  return floors.reduce<ModelFloor | null>((closest, floor) => (measureGap(floor) <= (closest ? measureGap(closest) : MOUTH_YARDS) ? floor : closest), null);
};

const findModelFloors = (grid: ZoneGrid, solids: Iterable<Float32Array>): ModelFloors => {
  const mouths = new Map<number, ModelFloor>();
  const floors = new Map<number, readonly ModelFloor[]>();
  for (const [square, samples] of sampleFloors(grid, solids)) {
    if (grid.isKnown[square] !== 1) continue;
    const [all, ground] = [joinSamples(samples), grid.middles[square] ?? 0];
    const isHole = grid.isHole[square] === 1;
    const mouth = isHole ? findMouth(all, ground) : null;
    if (mouth) mouths.set(square, mouth);
    const others = all.filter((floor) => floor !== mouth && (isHole || Math.abs(floor.height - ground) > GROUND_YARDS));
    if (others.length > 0) floors.set(square, others);
  }
  return { mouths, floors };
};

export { findModelFloors };
export type { ModelFloor, ModelFloors };
