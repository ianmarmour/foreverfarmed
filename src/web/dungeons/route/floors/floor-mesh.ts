// A dungeon's floors as triangles for the graphics card.
import type { DungeonFloors, DungeonPoint } from '../../../../schema/dungeon-map.ts';

/** A square yard of floor. */
interface FloorSquare {
  readonly east: number;
  readonly south: number;
  readonly height: number;
}

/** The floors as triangles, with four numbers for each corner: its place and how light it is. */
interface FloorMesh {
  readonly corners: Float32Array<ArrayBuffer>;
  /** How many corners the floors and walls have. Those of the ground under them follow. */
  readonly floorCount: number;
}

/** Heights are stored in twentieths of a yard. */
const HEIGHT_STEP = 20;
/** Squares are neighbors up to this many yards up or down. */
const LARGEST_STEP = 1.7;
const WALL_HEIGHT = 1.8;
/** Yards from the lowest point of the way down to the ground. */
const GROUND_DEPTH = 9;
const GROUND_LIGHT = 0.42;
/** How light each wall is, by the side of the square that it is on. */
const WALL_LIGHT = { north: 0.8, south: 0.6, west: 0.7, east: 0.55 } as const;

const readSquares = ({ lowestHeight, squares }: DungeonFloors): readonly FloorSquare[] => {
  const bytes = Uint8Array.from(atob(squares), (character) => character.charCodeAt(0));
  const numbers = new Int16Array(bytes.buffer);
  return Array.from({ length: numbers.length / 3 }, (_, index) => {
    const [east = 0, south = 0, height = 0] = numbers.subarray(index * 3, index * 3 + 3);
    return { east, south, height: lowestHeight + height / HEIGHT_STEP };
  });
};

const createKey = (east: number, south: number): number => east * 8192 + south;

/** Finds the height of the floor at a square, on the storey of `height`, or null where there is none. */
const createFloorFinder = (squares: readonly FloorSquare[]) => {
  const heights = new Map<number, number[]>();
  for (const { east, south, height } of squares) {
    const key = createKey(east, south);
    const known = heights.get(key);
    if (known) known.push(height);
    else heights.set(key, [height]);
  }
  return (east: number, south: number, height: number): number | null => {
    let best: number | null = null;
    for (const candidate of heights.get(createKey(east, south)) ?? []) {
      const step = Math.abs(candidate - height);
      if (step < LARGEST_STEP && (best === null || step < Math.abs(best - height))) best = candidate;
    }
    return best;
  };
};

/** Two triangles with the same light. */
const createQuad = (first: DungeonPoint, second: DungeonPoint, third: DungeonPoint, fourth: DungeonPoint, light: number): readonly number[] =>
  [first, second, third, first, third, fourth].flatMap(({ east, south, height }) => [east, south, height, light]);

const createWall = (from: DungeonPoint, to: DungeonPoint, light: number): readonly number[] =>
  createQuad(from, to, { ...to, height: to.height + WALL_HEIGHT }, { ...from, height: from.height + WALL_HEIGHT }, light);

/** One square of floor. It shares its corners with its neighbors, and has a low wall where it has none. */
const createSquare = ({ east, south, height }: FloorSquare, findFloor: ReturnType<typeof createFloorFinder>): readonly number[] => {
  const find = (right: number, down: number): number | null => findFloor(east + right, south + down, height);
  const [north, below, left, right] = [find(0, -1), find(0, 1), find(-1, 0), find(1, 0)];
  const createCorner = (toEast: 0 | 1, toSouth: 0 | 1): DungeonPoint => {
    const around = [toSouth ? below : north, toEast ? right : left, find(toEast ? 1 : -1, toSouth ? 1 : -1)].filter((neighbor) => neighbor !== null);
    const sum = around.reduce((total, neighbor) => total + neighbor, height);
    return { east: east + toEast, south: south + toSouth, height: sum / (around.length + 1) };
  };
  const [northWest, northEast, southEast, southWest] = [createCorner(0, 0), createCorner(1, 0), createCorner(1, 1), createCorner(0, 1)];
  // Slopes toward the north and the west are lighter.
  const slope = (northWest.height + northEast.height - southEast.height - southWest.height) * 0.18
    + (northWest.height + southWest.height - northEast.height - southEast.height) * 0.12;
  return [
    ...createQuad(northWest, northEast, southEast, southWest, 1.12 + slope),
    ...(north === null ? createWall(northWest, northEast, WALL_LIGHT.north) : []),
    ...(below === null ? createWall(southWest, southEast, WALL_LIGHT.south) : []),
    ...(left === null ? createWall(northWest, southWest, WALL_LIGHT.west) : []),
    ...(right === null ? createWall(northEast, southEast, WALL_LIGHT.east) : []),
  ];
};

/** Makes the triangles of a dungeon's floors, and of the ground far below them. */
const createFloorMesh = (floors: DungeonFloors, [width, length]: readonly [number, number], lowestWay: number): FloorMesh => {
  const squares = readSquares(floors);
  const findFloor = createFloorFinder(squares);
  const parts = squares.map((square) => createSquare(square, findFloor));
  const height = lowestWay - GROUND_DEPTH;
  const ground = createQuad({ east: 0, south: 0, height }, { east: width, south: 0, height }, { east: width, south: length, height }, { east: 0, south: length, height }, GROUND_LIGHT);
  const floorNumbers = parts.reduce((total, part) => total + part.length, 0);
  const corners = new Float32Array(floorNumbers + ground.length);
  let position = 0;
  for (const part of [...parts, ground]) {
    corners.set(part, position);
    position += part.length;
  }
  return { corners, floorCount: floorNumbers / 4 };
};

export { createFloorMesh };
export type { FloorMesh };
