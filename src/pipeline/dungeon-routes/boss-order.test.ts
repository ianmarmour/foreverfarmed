import { describe, expect, it } from 'vitest';
import { createDungeon } from '../../../tst/samples.ts';
import { createClient } from '../testing/client-models.ts';
import { createPlan } from '../testing/dungeon.ts';
import { readBossOrder } from './boss-order.ts';
import type { DungeonDescription } from './description.ts';

const [BARON, UNFORGIVEN, SUMMONED, UNKNOWN] = [1, 10516, 3, 4];
const NAMES = new Map([[BARON, 'Baron Rivendare'], [UNFORGIVEN, 'The Unforgiven'], [SUMMONED, 'Postmaster Malown'], [UNKNOWN, 'Skul']]);
const createRow = (difficulty: string, name: string, order: string) => ({ MapID: '329', DifficultyID: difficulty, Name_lang: name, OrderIndex: order });
const rows = [createRow('1', 'Baron Rivendare', '100'), createRow('2', 'BARON RIVENDARE', '900'), createRow('2', 'The Unforgiven', '8000'), createRow('2', 'Postmaster Malown', '300')];

const description: DungeonDescription = {
  name: 'Stratholme Live',
  mapId: 329,
  dungeon: createDungeon(),
  plan: createPlan({ [BARON]: {}, [UNFORGIVEN]: {}, [SUMMONED]: {}, [UNKNOWN]: {} }),
  questPlaces: [],
  unplaced: [],
  objects: [],
  shares: { standing: new Map(), bossCorpses: 0, findShare: () => 1 },
  orderedIds: new Set([BARON, UNFORGIVEN, UNKNOWN]),
};

describe('readBossOrder', () => {
  it('takes the fullest list, with the corrections, and without what a quest brings', async () => {
    const order = await readBossOrder(createClient({ files: {}, tables: { DungeonEncounter: rows } }), description, (mobId) => NAMES.get(mobId) ?? '');
    expect([...order].toSorted(([first], [second]) => first - second)).toEqual([[BARON, 900], [UNFORGIVEN, 1500]]);
  });
});
