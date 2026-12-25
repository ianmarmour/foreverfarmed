// Finds the packs that a dungeon's mobs stand in, and how far a group walks between them.
import { sumBy } from '../../../domain/statistics.ts';
import { countTo } from '../../requests/batch.ts';
import type { Place } from './spawn-file.ts';

/** How many packs there are, and the yards from each one to the next. */
interface PackWalk {
  readonly packCount: number;
  readonly walkYards: number;
}

/** Mobs this close to each other fight together. */
const PACK_YARDS = 15;

/** The yards between two places, where a yard of height counts twice, because it is often another floor. */
const measureGap = (first: Place, second: Place): number => Math.hypot(first.x - second.x, first.y - second.y, (first.z - second.z) * 2);

/** Splits places into groups, where each place is within reach of another one in its group. Gives their indexes in order. */
const groupPlaces = (places: readonly Place[], reach: number): readonly (readonly number[])[] => {
  const left = new Set(places.keys());
  const groups: number[][] = [];
  for (const start of places.keys()) {
    if (!left.delete(start)) continue;
    const group = [start];
    for (const index of group) {
      const place = places[index];
      const near = place ? [...left].filter((other) => measureGap(place, places[other] ?? place) <= reach) : [];
      for (const other of near) left.delete(other);
      group.push(...near);
    }
    groups.push(group.toSorted((first, second) => first - second));
  }
  return groups;
};

const findCenter = (places: readonly Place[]): Place => ({
  x: sumBy(places, ({ x }) => x / places.length),
  y: sumBy(places, ({ y }) => y / places.length),
  z: sumBy(places, ({ z }) => z / places.length),
});

/** The yards of a walk through all places that always goes to the closest one left. */
const measureWalk = ([start, ...places]: readonly Place[]): number => {
  if (!start) return 0;
  const left = new Set(places);
  let here = start;
  let yards = 0;
  for (const _ of countTo(places.length)) {
    const distances = [...left].map((place) => ({ place, distance: Math.hypot(here.x - place.x, here.y - place.y, here.z - place.z) }));
    const closest = distances.reduce((best, other) => (other.distance < best.distance ? other : best));
    left.delete(closest.place);
    yards += closest.distance;
    here = closest.place;
  }
  return yards;
};

/** Measures the walk through all packs in straight lines, or gives null when too few places are known. */
const measurePacks = (places: readonly Place[]): PackWalk | null => {
  if (places.length < 2) return null;
  const centers = groupPlaces(places, PACK_YARDS).map((group) => findCenter(group.flatMap((index) => places[index] ?? [])));
  return { packCount: centers.length, walkYards: Math.round(measureWalk(centers)) };
};

export { groupPlaces, measureGap, measurePacks };
export type { PackWalk };
