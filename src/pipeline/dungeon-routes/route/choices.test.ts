import { describe, expect, it } from 'vitest';
import type { MobSpawn } from '../../dungeons/places/spawn-file.ts';
import { createPlan, createSpawn } from '../../testing/dungeon.ts';
import { settleChoices } from './choices.ts';
import type { Pack } from '../packs/packs.ts';
import type { Stop } from './stops.ts';
import type { Visit } from './tour.ts';

const [TRASH, BOSS, KEEPER] = [1, 2, 3];
const NO_STOP: Stop = { bossId: null, quest: null, gate: null, gatedBossId: null, order: null, spots: [] };

const createPack = (spawns: readonly MobSpawn[], bossId: number | null = null): Pack => ({ mobs: spawns.map((spawn) => ({ spawn, count: spawn.count })), bossId, floor: 0, isScripted: false });

/** Goes to one of some packs. */
const visitPack = (stop: Partial<Stop>, packs: readonly number[], pack: number): Visit => {
  const spots = packs.map((other) => ({ floor: other, pack: other, place: { x: 0, y: 0, z: 0 } }));
  return { stop: { ...NO_STOP, ...stop, spots }, spot: { floor: pack, pack, place: { x: 0, y: 0, z: 0 } } };
};

const listCounts = (packs: readonly Pack[]): readonly (readonly (readonly number[])[])[] => packs.map(({ mobs }) => mobs.map(({ spawn, count }) => [spawn.mobId, count]));

describe('settleChoices', () => {
  it('puts a boss where the tour looks for it', () => {
    const plan = createPlan({ [TRASH]: {}, [BOSS]: { role: 'goal' } });
    const createCorner = (): Pack => createPack([createSpawn(BOSS, 0, 0, { count: 0.5 }), createSpawn(TRASH, 0, 0)], BOSS);
    const settled = settleChoices(plan, [createCorner(), createCorner()], [visitPack({ bossId: BOSS }, [0, 1], 1)]);
    expect(listCounts(settled)).toEqual([[[TRASH, 1]], [[TRASH, 1], [BOSS, 1]]]);
    expect(settled.map(({ bossId }) => bossId)).toEqual([null, BOSS]);
  });

  it('puts one keeper in each place of a gate that the tour goes to', () => {
    const spawns = [1, 2, 3].map((place) => createSpawn(KEEPER, place * 10, 0, { count: 0.8 }));
    const plan = createPlan({ [KEEPER]: {} }, { gates: [{ bossId: BOSS, needed: 1, spawns }] });
    const settled = settleChoices(plan, spawns.map((spawn) => createPack([spawn])), [visitPack({ gate: 0 }, [0, 1, 2], 1)]);
    expect(settled.map(({ mobs }) => mobs[0]?.count.toFixed(2))).toEqual(['0.70', '1.00', '0.70']);
  });

  it('changes nothing about mobs with one place', () => {
    const packs = [createPack([createSpawn(BOSS, 0, 0)], BOSS)];
    expect(settleChoices(createPlan({ [BOSS]: { role: 'goal' } }), packs, [visitPack({ bossId: BOSS }, [0], 0)])).toEqual(packs);
  });
});
