import { describe, expect, it } from 'vitest';
import { type TagWish, placeNames, placeTags } from './tags.ts';

const createWish = (changes: Partial<TagWish> = {}): TagWish => ({ pull: 0, isBoss: false, isPointed: false, points: [{ x: 100, y: 100 }], ...changes });
const space = { crowd: [], size: 10, reach: 10 };

describe('placeTags', () => {
  it('puts a boss on its spot, and a second one there above it', () => {
    const [first, second] = placeTags([createWish({ isBoss: true }), createWish({ pull: 1, isBoss: true })], space);

    expect(first).toMatchObject({ pull: 0, x: 100, y: 100 });
    expect(second).toMatchObject({ pull: 1, x: 100, y: 76 });
  });

  it('puts the others on the edge of their area with the fewest mobs', () => {
    expect(placeTags([createWish()], space)).toMatchObject([{ x: 100, y: 84 }]);
    expect(placeTags([createWish()], { ...space, crowd: [{ x: 100, y: 84 }] })).toMatchObject([{ x: 116, y: 100 }]);
  });

  it('leaves out a tag without room, unless the player points at it', () => {
    const crowded = [0, 1, 2, 3, 4].map((pull) => createWish({ pull }));

    expect(placeTags(crowded, space).map(({ pull }) => pull)).toEqual([0, 1, 2, 3]);
    expect(placeTags(crowded.map((wish) => ({ ...wish, isPointed: wish.pull === 4 })), space).map(({ pull }) => pull)).toContain(4);
  });
});

describe('placeNames', () => {
  const viewport = { width: 400, height: 300 };
  const boss = { text: 'Hamhock', width: 60, isPointed: false };

  it('writes a name beside its tag, on the side with room', () => {
    expect(placeNames([{ ...boss, x: 100, y: 100 }], [], viewport)).toMatchObject([{ align: 'left', x: 117, y: 100 }]);
    expect(placeNames([{ ...boss, x: 380, y: 100 }], [], viewport)).toMatchObject([{ align: 'right', x: 363, y: 100 }]);
    expect(placeNames([{ ...boss, x: 100, y: 100 }], [{ x: 130, y: 100 }], viewport)).toMatchObject([{ align: 'right' }]);
  });

  it('leaves out a name that fits nowhere, unless the player points at it', () => {
    const narrow = { width: 50, height: 300 };

    expect(placeNames([{ ...boss, x: 25, y: 100 }], [], narrow)).toEqual([]);
    expect(placeNames([{ ...boss, x: 25, y: 100, isPointed: true }], [], narrow)).toMatchObject([{ align: 'left' }]);
  });
});
