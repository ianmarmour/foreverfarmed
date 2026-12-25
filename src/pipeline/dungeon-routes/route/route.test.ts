import { describe, expect, it } from 'vitest';
import { createArea, createFloor, createPlan, createSpawn, createWall } from '../../testing/dungeon.ts';
import { findPlace } from '../floors/floor-search.ts';
import type { RoutePlan } from '../plan.ts';
import { type Route, findRoute } from './route.ts';

const [TRASH, WEAK, FIRST, LAST, RARE, GUEST] = [1, 2, 3, 4, 5, 6];
const MOBS = {
  [TRASH]: { usualKills: 1 },
  [WEAK]: { isWeak: true, level: 1 },
  [FIRST]: { role: 'goal' },
  [LAST]: { role: 'goal', afterId: FIRST },
  [RARE]: { role: 'option' },
  [GUEST]: { level: 1 },
} as const;

/** A hall to the north. A side hall leads west from it at 60 yards north. */
const HALLS = [
  createFloor(createArea(-5, -8, 120, 8)),
  createFloor(createArea(55, 8, 65, 160)),
  createWall([-5, 8.2], [55, 8.2]),
  createWall([65, 8.2], [120, 8.2]),
  createWall([55.2, 8], [55.2, 160]),
  createWall([65.2, 8], [65.2, 160]),
];

const findTestRoute = (changes: Partial<RoutePlan>): Route => findRoute(createPlan(MOBS, changes), new Map([[LAST, 2], [FIRST, 1]]), HALLS);

/** Says for each pack whether it is pulled. */
const listPulled = ({ packs }: Route): readonly (readonly [mobId: number | undefined, isPulled: boolean])[] => packs.map(({ mobs, at }) => [mobs[0]?.mobId, at !== null]);

describe('findRoute', () => {
  it('walks to the bosses in order, and leaves what is out of the way alone', () => {
    const spawns = [createSpawn(LAST, 30, 0), createSpawn(FIRST, 110, 0), createSpawn(TRASH, 75, 0), createSpawn(TRASH, 60, 70), createSpawn(RARE, 60, 150)];
    const route = findTestRoute({ spawns });
    expect(listPulled(route)).toEqual([[LAST, true], [FIRST, true], [TRASH, true], [TRASH, false], [RARE, false]]);
    expect(route.skippedIds).toEqual([RARE]);
    expect([route.lost, route.unreachedIds]).toEqual([[], []]);
    expect(route.way.length).toBe(route.line.length);
    expect(route.walkYards).toBeGreaterThan(100);
    expect(findPlace(route.grid, route.way.at(-1) ?? -1).x).toBeCloseTo(30, 0);
  });

  it('turns off for a quest that is close', () => {
    const { quests, line } = findTestRoute({ spawns: [createSpawn(LAST, 110, 0)], questPlaces: [[{ x: 60, y: 14, z: 0 }], [{ x: 60, y: 150, z: 0 }]] });
    expect(quests).toMatchObject([{ quest: 0, place: { x: 60, y: 14, z: 0 } }]);
    expect(line[quests[0]?.at ?? -1]?.y).toBeGreaterThan(9);
  });

  it('says which mobs no way leads to', () => {
    const cellar = createSpawn(TRASH, 60, 0, { z: -45 });
    expect(findTestRoute({ spawns: [createSpawn(LAST, 30, 0), cellar] }).lost).toEqual([cellar]);
  });
});

describe('findRoute beside the way', () => {
  it('pulls weak packs that are close, and others while groups usually kill as many', () => {
    const side = [createSpawn(WEAK, 60, 14), createSpawn(TRASH, 60, 26)];
    expect(listPulled(findTestRoute({ spawns: [createSpawn(LAST, 110, 0), ...side] }))).toEqual([[LAST, true], [WEAK, true], [TRASH, true]]);
    const plan = createPlan({ ...MOBS, [TRASH]: { usualKills: 0 } }, { spawns: [createSpawn(LAST, 110, 0), createSpawn(TRASH, 60, 26)] });
    expect(listPulled(findRoute(plan, new Map(), HALLS))).toEqual([[LAST, true], [TRASH, false]]);
  });

  it('fights what a script brings close to the way', () => {
    const scripted = [createSpawn(GUEST, 60, 5), createSpawn(GUEST, 60, 70)];
    expect(listPulled(findTestRoute({ spawns: [createSpawn(LAST, 110, 0)], scripted }))).toEqual([[LAST, true], [GUEST, true], [GUEST, false]]);
  });

  it('meets a patrol where its path is the closest to the way', () => {
    const roams = [60, 70, 0, 60, 0, 0];
    const { packs } = findTestRoute({ spawns: [createSpawn(LAST, 110, 0), createSpawn(TRASH, 60, 70, { roams })] });
    expect(packs[1]?.at).not.toBeNull();
    expect(packs[1]?.mobs[0]?.place.y).toBeLessThan(20);
  });
});
