import { describe, expect, it } from 'vitest';
import type { ClassicCreature } from './sources/classic.ts';
import type { Spawns } from './sources/npc.ts';
import { isSummoned } from './summoned.ts';
import { createCreature, createNpc } from './testing/sources.ts';

const PLACES: Spawns = new Map([[1377, [{ x: 20, y: 30 }]]]);

/** Whether a mob is summoned that the 1.12 game has no spawn for, and of which NorgannonDB has a place. */
const check = ({ changes = {}, spawns = new Map(), respawnSeconds = 0 }: { changes?: Partial<ClassicCreature>; spawns?: Spawns; respawnSeconds?: number }) =>
  isSummoned({ creature: createCreature({ spawnCount: 0, ...changes }), questie: createNpc({ spawns }), norgannon: { ...createNpc({ spawns: PLACES }), respawnSeconds } });

describe('isSummoned', () => {
  it('finds a mob that 1.12 knows without a spawn', () => {
    expect(check({})).toBe(true);
    expect(check({ respawnSeconds: 999_999_999 })).toBe(true);
    expect(isSummoned({ creature: createCreature({ spawnCount: 0 }), questie: undefined, norgannon: undefined })).toBe(true);
  });

  it.each([
    ['has a spawn in 1.12', { changes: { spawnCount: 1 } }],
    ['is a rare', { changes: { rank: 4 } }],
    ['is a rare elite', { changes: { rank: 2 } }],
    ['has a place in QuestieDB', { spawns: PLACES }],
    ['was seen to come back', { respawnSeconds: 360 }],
  ])('takes a mob that %s to stand there by itself', (_, facts) => expect(check(facts)).toBe(false));

  it('says nothing about a new mob', () => {
    expect(isSummoned({ creature: undefined, questie: undefined, norgannon: undefined })).toBe(false);
  });
});
