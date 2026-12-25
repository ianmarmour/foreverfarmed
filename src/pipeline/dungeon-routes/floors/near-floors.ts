// The floor around a way as squares of a yard, for the map and its 3D view.
import type { DungeonPoint } from '../../../schema/dungeon-map.ts';
import type { FloorGrid } from './floor-grid.ts';
import { findPlace, measureWalks } from './floor-search.ts';

/** The north-west corner of a map, in world yards. */
interface MapCorner {
  readonly north: number;
  readonly west: number;
}

/** One storey of a square yard: the heights of its floors, added up, and how many there are. */
interface Storey {
  readonly east: number;
  readonly south: number;
  height: number;
  count: number;
}

/** Heights this close to each other are one storey, in yards. */
const STOREY_YARDS = 2.5;
/** A square yard with fewer floors than this is left out. */
const LEAST_FLOORS = 2;

/** Lists the square yards of floor within some yards on foot of other floors. */
const listNearFloors = (grid: FloorGrid, starts: readonly number[], reach: number, { north, west }: MapCorner): readonly DungeonPoint[] => {
  const storeys = new Map<string, Storey>();
  const addFloor = (floor: number): void => {
    const { x, y, z } = findPlace(grid, floor);
    const [east, south] = [Math.floor(west - y), Math.floor(north - x)];
    for (let level = 0; ; level += 1) {
      const key = `${east},${south},${level}`;
      const storey = storeys.get(key);
      if (!storey) {
        storeys.set(key, { east, south, height: z, count: 1 });
        return;
      }
      if (Math.abs(storey.height / storey.count - z) >= STOREY_YARDS) continue;
      storey.height += z;
      storey.count += 1;
      return;
    }
  };
  for (const [floor, yards] of measureWalks(grid, starts, reach).entries()) if (yards !== Infinity) addFloor(floor);
  return [...storeys.values()].filter(({ count }) => count >= LEAST_FLOORS).map(({ east, south, height, count }) => ({ east, south, height: height / count }));
};

export { listNearFloors };
export type { MapCorner };
