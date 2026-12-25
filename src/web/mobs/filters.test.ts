import { describe, expect, it } from 'vitest';
import type { Mob } from '../../schema/mob.ts';
import { createMob, createMobFarm } from '../../../tst/samples.ts';
import { DEFAULT_MOB_FILTERS, type MobFilterId, filterMobs } from './filters.ts';

const NORMAL = createMobFarm();
const ELITE = createMobFarm({ mob: createMob({ id: 2, rank: 'elite' }) });
const RARE_ELITE = createMobFarm({ mob: createMob({ id: 3, rank: 'rareElite', placeKind: 'dungeon', levels: { low: 40, high: 46 } }) });
const RISKY = createMobFarm({ mob: createMob({ id: 4 }), spike: { itemId: 1, amount: 4 } });
const FARMS = [NORMAL, ELITE, RARE_ELITE, RISKY];

const findIds = (filters: readonly MobFilterId[], farms = FARMS): readonly number[] => filterMobs(farms, new Set(filters)).map(({ mob }) => mob.id);

describe('filterMobs', () => {
  it('shows normal mobs of the open world by default', () => expect(findIds([...DEFAULT_MOB_FILTERS])).toEqual([NORMAL.mob.id]));
  it('shows everything without filters', () => expect(findIds([])).toHaveLength(FARMS.length));
  it('shows mobs that match any filter of a group', () => expect(findIds(['elite', 'rare'])).toEqual([2, 3]));
  it('shows mobs that match every group', () => expect(findIds(['elite', 'rare', 'dungeon'])).toEqual([3]));
  it('counts a mob in every level range that it reaches into', () => {
    expect(findIds(['lv45'])).toContain(3);
    expect(findIds(['lv35'])).toEqual([3]);
  });
  it('finds mobs whose gold is uncertain', () => expect(findIds(['confLow'])).toEqual([4]));

  it.each([
    ['withFaction', { isFactionNpc: true }],
    ['withEvent', { isEventOnly: true }],
    ['withEvent', { isSummoned: true }],
  ] as const satisfies readonly (readonly [MobFilterId, Partial<Mob>])[])('hides some mobs without %s', (filter, change) => {
    const farms = [createMobFarm({ mob: createMob(change) })];
    expect(findIds([], farms)).toEqual([]);
    expect(findIds([filter], farms)).toHaveLength(1);
  });

  it('always shows a boss that its dungeon brings out', () => {
    expect(findIds([], [createMobFarm({ mob: createMob({ placeKind: 'dungeon', isSummoned: true }) })])).toHaveLength(1);
  });
});
