import { describe, expect, it } from 'vitest';
import { lootPoolsSchema, mobsSchema } from './mob.ts';

const STORED = [7441, 'Winterfall Totemic', 54, 55, 0, 'Winterspring', 'w', 15, 90, 240, 8 | 16, [[12384, 20, 0.2, 8]], 538, 360, 14, 0, 0, 82];

describe('mobsSchema', () => {
  it('gives every stored value a name', () => {
    const [mob] = mobsSchema.parse([STORED]);

    expect(mob).toMatchObject({
      id: 7441,
      levels: { low: 54, high: 55 },
      rank: 'normal',
      placeKind: 'world',
      spawnCount: 15,
      spawnsUp: 14,
      respawnSeconds: 360,
      isSkinnable: true,
      isCoinMeasured: true,
      isFactionNpc: false,
      topDrops: [{ itemId: 12384, chance: 20, units: 0.2, isMeasured: true, isQuestOnly: false }],
    });
  });

  it('tells an unknown health and spawn gap from zero', () => {
    const [mob] = mobsSchema.parse([STORED]);

    expect(mob).toMatchObject({ health: null, spawnGap: null });
  });

  it.each([
    ['rank', 4, 9],
    ['kind of place', 6, 'x'],
  ])('rejects an unknown %s', (_, column, value) => {
    expect(mobsSchema.safeParse([STORED.with(column, value)]).success).toBe(false);
  });
});

describe('lootPoolsSchema', () => {
  it('reads spawn points in percent of the zone map', () => {
    const pools = lootPoolsSchema.parse({ 7441: { l: [], s: [], m: { 618: [655, 372, 660, 380] } } });

    expect(pools.get(7441)?.spawnPoints.get(618)).toEqual([{ x: 65.5, y: 37.2 }, { x: 66, y: 38 }]);
  });
});
