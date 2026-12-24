// The mobs that attack a player in each gathering zone. The paths step leads around them.
import { z } from 'zod';
import { createTable } from '../../schema/codec.ts';
import { roundTo } from '../round.ts';
import type { MapPoint } from '../sources/npc.ts';
import type { OpenWorldMob } from './mobs.ts';

/** A mob that attacks players, in percent of the zone map. */
interface Attacker extends MapPoint {
  readonly level: number;
  readonly health: number;
  readonly damagePerSecond: number;
  readonly isElite: boolean;
}

const storedAttacker = z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]);
/** `state/terrain/hostile.json`: the attackers of each zone. */
const attackersSchema = createTable(
  z.array(
    z.codec(storedAttacker, z.custom<Attacker>(), {
      decode: ([x, y, level, health, isElite, damagePerSecond]): Attacker => ({ x, y, level, health, damagePerSecond, isElite: isElite === 1 }),
      encode: ({ x, y, level, health, isElite, damagePerSecond }): z.output<typeof storedAttacker> => [x, y, level, health, Number(isElite), damagePerSecond],
    }),
  ),
);

/** Whether a place is on the map. Places inside an instance are below zero. */
const isOnMap = ({ x }: MapPoint): boolean => x >= 0;

const listAttackers = (mobs: readonly OpenWorldMob[], zoneIds: Iterable<number>, isAttacking: (factionId: number, zoneId: number) => boolean): ReadonlyMap<number, Attacker[]> =>
  new Map(
    [...zoneIds].flatMap((zoneId): (readonly [number, Attacker[]])[] => {
      const attackers = mobs
        .filter(({ factionId }) => isAttacking(factionId, zoneId))
        .flatMap(({ level, health, damagePerSecond, isElite, spawns }) =>
          (spawns.get(zoneId) ?? []).filter(isOnMap).map(({ x, y }) => ({ x: roundTo(x, 2), y: roundTo(y, 2), level, health, damagePerSecond, isElite })),
        )
        .toSorted((first, second) => first.x - second.x || first.y - second.y);
      return attackers.length > 0 ? [[zoneId, attackers]] : [];
    }),
  );

export { attackersSchema, isOnMap, listAttackers };
export type { Attacker };
