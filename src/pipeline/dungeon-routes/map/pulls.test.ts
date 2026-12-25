import { describe, expect, it } from 'vitest';
import { countTo } from '../../requests/batch.ts';
import type { Place } from '../../dungeons/places/spawn-file.ts';
import { findPartStarts, groupPulls } from './pulls.ts';
import type { RoutePack } from '../route/route.ts';

/** A way of 100 yards to the north, with a place for each yard. */
const LINE: readonly Place[] = countTo(101).map((x) => ({ x, y: 0, z: 0 }));

const createPack = (at: number | null, changes: Partial<RoutePack> = {}): RoutePack => {
  const count = changes.count ?? 2;
  return { mobs: [{ mobId: changes.bossId ?? 1, count, place: { x: at ?? 0, y: 5, z: 0 } }], bossId: null, floor: 0, isScripted: false, distance: 0, ...changes, count, at };
};

const listPulls = (packs: readonly RoutePack[]): readonly (readonly (number | null)[])[] => groupPulls({ line: LINE, packs }).map((pull) => pull.packs.map(({ at }) => at));

describe('groupPulls', () => {
  it('puts packs together that are met soon after each other', () => {
    expect(listPulls([createPack(40), createPack(10), createPack(null), createPack(20)])).toEqual([[10, 20], [40]]);
  });

  it('keeps pulls small, and scripted mobs apart', () => {
    expect(listPulls([createPack(10, { count: 5 }), createPack(12, { count: 3 }), createPack(14, { count: 1 })])).toEqual([[10, 12], [14]]);
    expect(listPulls([createPack(10), createPack(11, { isScripted: true }), createPack(12)])).toEqual([[10], [11], [12]]);
  });

  it('has one boss in a pull, which is there in most runs', () => {
    const pulls = groupPulls({ line: LINE, packs: [createPack(10, { bossId: 7, count: 1 }), createPack(10), createPack(12, { bossId: 8, count: 1 }), createPack(50, { bossId: 9, count: 0.2 })] });
    expect(pulls.map(({ bossId, packs }) => [bossId, packs.length])).toEqual([[7, 2], [8, 1], [null, 1]]);
  });
});

describe('findPartStarts', () => {
  /** Goes 100 yards north, up some stairs, and back south above the way. */
  const createLoop = (height: number): readonly Place[] => [...LINE, ...countTo(101).map((step) => ({ x: 100 - step, y: 0, z: height }))];
  const createPulls = (places: readonly number[]) => places.map((at) => ({ at, bossId: null, packs: [] }));

  it('starts a part where the way goes on above itself', () => {
    expect(findPartStarts(createLoop(12), createPulls([10, 20, 30, 110, 120, 130]))).toEqual([0, 101]);
    expect(findPartStarts(createLoop(5), createPulls([10, 20, 30, 110, 120, 130]))).toEqual([0]);
  });

  it('joins a part with few pulls to the one before', () => {
    expect(findPartStarts(createLoop(12), createPulls([10, 20, 30, 110, 120]))).toEqual([0]);
  });

  it('is one part when the way only crosses itself', () => {
    const crossing = [...LINE, ...countTo(60).map((step) => ({ x: 50, y: 30 - step, z: 12 }))];
    expect(findPartStarts(crossing, createPulls([10, 20, 30, 110, 120, 130]))).toEqual([0]);
  });
});
