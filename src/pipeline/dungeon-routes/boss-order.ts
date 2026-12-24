// The order of a dungeon's fights, as the game client numbers them.
import type { ClientFiles } from '../client/client-files.ts';
import type { Row } from '../table.ts';
import type { DungeonDescription } from './description.ts';
import { BOSS_ORDER } from './known-places.ts';

/** Finds the list with the most fights. Some dungeons have one for each difficulty, and not all of those are complete. */
const pickFullest = (rows: readonly Row[]): readonly Row[] =>
  [...Map.groupBy(rows, ({ DifficultyID }) => DifficultyID).values()].reduce<readonly Row[]>((fullest, list) => (list.length >= fullest.length ? list : fullest), []);

/** Finds the place of each boss in the order. A boss is missing when the client doesn't know it by its name. */
const readBossOrder = async (client: ClientFiles, { mapId, plan, orderedIds }: DungeonDescription, findName: (mobId: number) => string): Promise<ReadonlyMap<number, number>> => {
  const fights = pickFullest(await client.findRows('DungeonEncounter', 'MapID', mapId));
  const numbers = new Map(fights.map((row) => [(row.Name_lang ?? '').toLowerCase(), Number(row.OrderIndex)]));
  return new Map(
    [...plan.mobs.keys()].flatMap((mobId) => {
      const order = BOSS_ORDER.get(mobId) ?? (orderedIds.has(mobId) ? numbers.get(findName(mobId).toLowerCase()) : undefined);
      return order === undefined ? [] : [[mobId, order] as const];
    }),
  );
};

export { readBossOrder };
