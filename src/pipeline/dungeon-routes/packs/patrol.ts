// The paths that some mobs walk back and forth on.
import type { MobSpawn, Place } from '../../dungeons/places/spawn-file.ts';
import { findFloor } from '../floors/floor-search.ts';
import type { Layout } from '../route/layout.ts';

/** Yards between the places on a path that are looked at. */
const POST_YARDS = 5;
/** Yards from a path to its floor. */
const PATH_REACH = 4;

/** Lists the corners of a mob's path, which is empty for one that has none. */
const listCorners = ({ roams }: MobSpawn): readonly Place[] => {
  if (roams === null || typeof roams === 'number') return [];
  return roams.flatMap((x, index) => (index % 3 === 0 ? [{ x, y: roams[index + 1] ?? 0, z: roams[index + 2] ?? 0 }] : []));
};

/** Lists the floors along a mob's path, one every few yards. Whoever comes near any of them meets the mob sooner or later. */
const listPosts = ({ grid, reachable }: Pick<Layout, 'grid' | 'reachable'>, spawn: MobSpawn): readonly number[] => {
  const corners = listCorners(spawn);
  const posts = new Set<number>();
  for (const [index, to] of corners.slice(1).entries()) {
    const from = corners[index] ?? to;
    const count = Math.max(1, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / POST_YARDS));
    for (let post = 0; post < count; post += 1) {
      const move = (start: number, end: number): number => start + ((end - start) * post) / count;
      const floor = findFloor(grid, { x: move(from.x, to.x), y: move(from.y, to.y), z: move(from.z, to.z) }, PATH_REACH, reachable);
      if (floor !== null) posts.add(floor);
    }
  }
  return [...posts];
};

export { listPosts };
