import { describe, expect, it } from 'vitest';
import type { PriceBook } from '../../domain/price.ts';
import type { Mob } from '../../schema/mob.ts';
import { createDrop, createItem, createListing, createMob, createMobFarm } from '../../../tst/samples.ts';
import { createNames } from '../text/names.ts';
import { searchMobs } from './search.ts';
import { describeMob, describePace, describeRisks, describeRiskyDrops, describeUnknownRespawn, formatLevels, formatRespawn } from './texts.ts';

const ITEMS = new Map([[14_047, createItem()]]);
const NAMES = createNames('de', ITEMS, { items: new Map([[14_047, 'Runenstoff']]), mobs: new Map([[7441, 'Totemiker der Winterfelle']]) });

describe('a mob', () => {
  it.each([
    [{}, '54–55'],
    [{ levels: { low: 60, high: 60 } }, '60'],
    [{ isEstimated: true }, '~54–55'],
    [{ isSkullLevel: true }, '??'],
    [{ levels: { low: 0, high: 0 } }, '?'],
  ])('with %j shows the levels %s', (change, text) => expect(formatLevels(createMob(change))).toBe(text));

  it.each([
    [{}, '5 min'],
    [{ placeKind: 'dungeon' }, 'resets'],
    [{ placeKind: 'raid', place: 'Molten Core' }, '7 days lockout'],
    [{ respawnSeconds: null }, null],
  ] as const)('with %j comes back after %j', (change, text) => expect(formatRespawn(createMob(change))).toBe(text));

  it('says what an unknown respawn counts as', () => {
    expect(describeUnknownRespawn(createMob())).toBe('Not in the 1.12 spawn tables: counted as 5 min');
    expect(describeUnknownRespawn(createMob({ rank: 'rare' }))).toBe('Not in the 1.12 spawn tables: counted as 13 h');
  });
});

describe('describeMob', () => {
  it.each([
    [{}, 'Winterspring (Open world) · level 54–55 · 10 spawns · Winterfall Totemic'],
    [{ spawnCount: 1, isFactionNpc: true, isEventOnly: true }, 'Winterspring (Open world) · level 54–55 · 1 spawn · other faction only · world event only · Winterfall Totemic'],
    [{ id: 1, spawnCount: 0 }, 'Winterspring (Open world) · level 54–55 · spawns unknown'],
    [{ id: 1, placeKind: 'dungeon', spawnCount: 0, spawnsUp: 0.32 }, 'Winterspring (Dungeon) · level 54–55 · in 32% of runs'],
    [{ id: 1, placeKind: 'dungeon', isEstimated: true, spawnsUp: 1 }, 'Winterspring (Dungeon) · level ~54–55 · 1 a run'],
    [{ id: 1, placeKind: 'dungeon', spawnCount: 0, spawnsUp: 7.6 }, 'Winterspring (Dungeon) · level 54–55 · about 8 a run'],
  ] as const satisfies readonly (readonly [Partial<Mob>, string])[])('with %j says %j', (change, text) => expect(describeMob(createMob(change), NAMES)).toBe(text));
});

describe('describePace', () => {
  it('names the pace of the player', () => expect(describePace(createMobFarm(), 350)).toBe('180 kills an hour at 350 DPS, 20 s a kill'));
  it('says when the spawns are the limit', () => {
    expect(describePace(createMobFarm({ killLimit: 43 }), 350)).toBe('43 kills an hour: its spawns allow only that many (you could kill 180 at 350 DPS)');
  });
});

it('says why the gold of a mob is uncertain', () => {
  const book: PriceBook = { items: ITEMS, listings: new Map([[14_047, createListing({ itemId: 14_047, price: 50_000, unitsSoldPerDay: 4, priceHistory: [10_000, null, 20_000, 10_000] })]]) };
  const farm = createMobFarm({ spike: { itemId: 14_047, amount: 4 }, slowSeller: { itemId: 14_047, amount: 71 } });

  expect(describeRisks(farm, book, NAMES)).toBe('Slow seller: Runenstoff, ~4 sold a day (71% of the gold)\nPrice spike: Runenstoff, 5g 0s now, usually 1g 0s');
  expect(describeRisks(createMobFarm(), book, NAMES)).toBe('');
  expect([...describeRiskyDrops(farm, book)]).toEqual([[14_047, "Slow seller: ~4 sold a day, 71% of this mob's gold\nPrice spike: 5g 0s now, usually 1g 0s"]]);
});

describe('searchMobs', () => {
  const FARMS = [createMobFarm({ mob: createMob({ topDrops: [createDrop({ itemId: 14_047 })] }) }), createMobFarm({ mob: createMob({ id: 2, name: 'Black Slayer', place: 'Blasted Lands' }) })];

  it.each([
    ['', 2],
    ['totemiker', 1],
    ['TOTEMIC', 1],
    ['blasted', 1],
    ['runenstoff', 1],
    ['runecloth', 1],
    ['nothing', 0],
  ])('finds %j in %i mobs', (text, count) => expect(searchMobs(FARMS, text, ITEMS, NAMES)).toHaveLength(count));
});
