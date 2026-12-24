import { describe, expect, it } from 'vitest';
import { itemSchema } from './item.ts';

const STORED: readonly unknown[] = ['Runecloth', 'C', 'cloth', '132903', 400, [['m', 33, 0.6, 1, 7441], ['h', 2, 0.02, 0, 'Peacebloom', 'Durotar', 1]], 1 | 8, 12, 50];

describe('itemSchema', () => {
  it('gives every stored value a name', () => {
    expect(itemSchema.parse(STORED)).toEqual({
      name: 'Runecloth',
      quality: 'common',
      category: 'cloth',
      icon: '132903',
      vendorPrice: 400,
      origin: [
        { kind: 'loot', mobId: 7441, chance: 33, units: 0.6, isPoorFarm: true },
        { kind: 'herbalism', name: 'Peacebloom', place: 'Durotar', skill: 1, chance: 2, units: 0.02 },
      ],
      sourceCount: 12,
      requiredLevel: 50,
      bindsOnPickup: true,
      isQuestItem: false,
      isNew: false,
      isCrafted: true,
    });
  });

  it.each([
    [null, 'unknown'],
    ['v', 'vendor'],
    [[], []],
  ])('reads the origin %j as %j', (stored, origin) => {
    const item = itemSchema.parse(STORED.with(5, stored));

    expect(item.origin).toEqual(origin);
    expect(itemSchema.encode(item)[5]).toEqual(stored);
  });

  it('rejects a quality that does not exist', () => {
    expect(itemSchema.safeParse(STORED.with(1, 'X')).success).toBe(false);
  });

  it('rejects a row with a missing value', () => {
    expect(itemSchema.safeParse(STORED.slice(0, 8)).success).toBe(false);
  });
});
