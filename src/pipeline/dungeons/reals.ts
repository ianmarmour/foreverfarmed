// What a Tarnished Undermine Real is worth, which bosses give each player once a day: the crate that Reals buy, with what
// players found in it.
import type { RealExchange } from '../../schema/dungeon.ts';
import { roundTo } from '../round.ts';
import type { RealGuide } from '../sources/dungeon-guide.ts';
import type { WowheadRecord } from '../sources/wowhead.ts';

/** The first offer that players have recorded openings of, or null when there is none. */
const createExchange = ({ offers }: RealGuide, crates: ReadonlyMap<number, WowheadRecord>): RealExchange | null => {
  for (const { itemId: crate, cost } of offers) {
    const loot = crates.get(crate)?.loot;
    if (!loot) continue;
    const items = [...loot.drops].map(([itemId, { seen, average }]) => ({ itemId, units: roundTo((seen / loot.total) * (average ?? 1), 4) }));
    return { crate, cost, opened: loot.total, items };
  }
  return null;
};

export { createExchange };
