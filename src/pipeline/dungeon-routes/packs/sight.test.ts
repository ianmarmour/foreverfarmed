import { describe, expect, it } from 'vitest';
import type { MobSpawn } from '../../dungeons/places/spawn-file.ts';
import { createArea, createFloor, createPlan, createSpawn, createWall } from '../../testing/dungeon.ts';
import { findFloor } from '../floors/floor-search.ts';
import { createLayout } from '../route/layout.ts';
import { createPacks } from './packs.ts';
import { createSight, listWatchers } from './sight.ts';

const [SAME_LEVEL, LOW_LEVEL, CALM] = [1, 2, 3];
const SOLIDS = [createFloor(createArea(-5, -40, 80, 40)), createWall([40.2, -40], [40.2, 0])];

/** Lists the yards north of the entrance, at some yards west, where a mob notices the group. */
const listNoticed = (spawn: MobSpawn, west: number): readonly number[] => {
  const plan = createPlan({ [SAME_LEVEL]: {}, [LOW_LEVEL]: { level: 8 }, [CALM]: { isCalm: true } }, { spawns: [spawn] });
  const layout = createLayout(plan, SOLIDS);
  const sight = createSight(plan, layout, createPacks(plan, layout));
  return [10, 20, 30, 38, 43, 50].filter((x) => listWatchers(sight, findFloor(layout.grid, { x, y: west, z: 0 }, 1) ?? -1).length > 0);
};

describe('createSight', () => {
  it('notices from farther away at a higher level', () => {
    expect(listNoticed(createSpawn(SAME_LEVEL, 30, 10), 10)).toEqual([10, 20, 30, 38, 43, 50]);
    expect(listNoticed(createSpawn(LOW_LEVEL, 30, 10), 10)).toEqual([20, 30, 38]);
    expect(listNoticed(createSpawn(CALM, 30, 10), 10)).toEqual([]);
  });

  it('sees nobody behind a wall', () => {
    expect(listNoticed(createSpawn(SAME_LEVEL, 30, -30), -30)).toEqual([10, 20, 30, 38]);
  });

  it('notices along the whole path of a patrol', () => {
    expect(listNoticed(createSpawn(LOW_LEVEL, 10, 10, { roams: [10, 10, 0, 50, 10, 0] }), 10)).toEqual([10, 20, 30, 38, 43, 50]);
  });
});
