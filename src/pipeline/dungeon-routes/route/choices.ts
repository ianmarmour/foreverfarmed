// Settles where a tour meets the mobs that can stand in any of several places.
import { sumBy } from '../../../domain/statistics.ts';
import type { MobSpawn } from '../../dungeons/places/spawn-file.ts';
import { type Pack, type PackMob, countMobs, findBoss, findPacks } from '../packs/packs.ts';
import type { RoutePlan } from '../plan.ts';
import type { Tour } from './tour.ts';

/** Puts a boss that can be in several places where the tour looks for it. */
const settleBosses = (plan: RoutePlan, packs: readonly Pack[], tour: Tour): readonly Pack[] => {
  const settled = [...packs];
  for (const { stop, spot } of tour) {
    const { bossId, spots } = stop;
    if (bossId === null || spots.length < 2) continue;
    const isBoss = ({ spawn }: PackMob): boolean => spawn.mobId === bossId;
    const count = sumBy(spots, ({ pack }) => countMobs(settled[pack ?? -1]?.mobs.filter(isBoss) ?? []));
    for (const { pack } of spots) {
      const before = settled[pack ?? -1];
      if (pack === null || !before) continue;
      const others = before.mobs.filter((mob) => !isBoss(mob));
      const found = pack === spot.pack ? before.mobs.filter(isBoss).slice(0, 1) : [];
      const mobs = [...others, ...found.map((mob) => ({ ...mob, count }))];
      settled[pack] = { ...before, mobs, bossId: found.length > 0 ? bossId : findBoss(plan, mobs) };
    }
  }
  return settled;
};

/** Puts one of a gate's mobs at each place where the tour looks for them, and shares the others out over the other places. */
const settleGates = (plan: RoutePlan, packs: readonly Pack[], tour: Tour, packOf: ReadonlyMap<MobSpawn, number>): readonly Pack[] => {
  const settled = [...packs];
  for (const [gate, { spawns }] of plan.gates.entries()) {
    const picked = new Set(tour.filter(({ stop }) => stop.gate === gate && stop.spots.length > 1).map(({ spot }) => spot.pack));
    if (picked.size === 0) continue;
    const standing = spawns.filter((spawn) => packOf.has(spawn));
    const share = Math.max(0, sumBy(standing, ({ count }) => count) - picked.size) / Math.max(1, standing.length - picked.size);
    for (const spawn of standing) {
      const pack = packOf.get(spawn) ?? -1;
      const before = settled[pack];
      if (!before) continue;
      const count = picked.delete(pack) ? 1 : share;
      settled[pack] = { ...before, mobs: before.mobs.map((mob) => (mob.spawn === spawn ? { ...mob, count } : mob)) };
    }
  }
  return settled;
};

/** Returns the packs as the tour meets them. */
const settleChoices = (plan: RoutePlan, packs: readonly Pack[], tour: Tour): readonly Pack[] => settleGates(plan, settleBosses(plan, packs, tour), tour, findPacks(packs));

export { settleChoices };
