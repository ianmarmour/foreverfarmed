// Describes the creatures of the 1.12 game: what they carry, how strong they are, and where they stand.
import { roundTo } from '../round.ts';
import type { ClassicCreature, ClassicLoot, InstanceSpawn } from '../sources/classic.ts';
import type { Dump } from './dump.ts';
import { type LootTables, rollTables } from './loot-chances.ts';
import { findMovements } from './movement.ts';
import { NO_SPAWNS, describeAllSpawns } from './spawn-facts.ts';
import type { OccupiedPoint } from './spawn-points.ts';
import { type CreatureKind, TABLES } from './tables.ts';

/** The maps of the two continents. Every other map is a dungeon, a raid, or a battleground. */
const CONTINENTS: ReadonlySet<number> = new Set([0, 1]);
/** Attack power that adds one damage per second. */
const POWER_PER_DAMAGE = 14;
const USUAL_SWING_SECONDS = 2;

const findMiddle = ([low, high]: readonly [number, number]): number => Math.round((low + high) / 2);

const measureHealth = ({ health: [low, high] }: CreatureKind): number | null => {
  const most = Math.max(high, low);
  return most > 0 ? findMiddle([low, most]) : null;
};

/** The damage per second of its weapon and its attack power together. */
const measureDamage = ({ melee: { damage, attackPower, multiplier, swingSeconds } }: CreatureKind): number | null => {
  const swing = swingSeconds || USUAL_SWING_SECONDS;
  const hit = ((damage[0] + damage[1]) / 2 + (attackPower / POWER_PER_DAMAGE) * swing) * (multiplier || 1);
  return hit > 0 ? Math.round(hit / swing) : null;
};

const listCreatures = (dump: Dump, points: readonly OccupiedPoint[], references: LootTables): ReadonlyMap<number, ClassicCreature> => {
  const loot: ReadonlyMap<number, ClassicLoot> = rollTables(dump.getRows(TABLES.creatureLoot), references);
  const skins = rollTables(dump.getRows(TABLES.skins), references);
  const spawns = describeAllSpawns(points, new Set(dump.getRows(TABLES.eventPoints).map(([pointId]) => pointId)));
  return new Map(
    dump.getRows(TABLES.creatures).map((kind) => [
      kind.creatureId,
      {
        ...(spawns.get(kind.creatureId) ?? NO_SPAWNS),
        coin: kind.coin,
        health: measureHealth(kind),
        damagePerSecond: measureDamage(kind),
        level: findMiddle(kind.levels),
        typeId: kind.typeId,
        rank: kind.rank,
        loot: loot.get(kind.lootId) ?? null,
        skins: skins.get(kind.skinsId) ?? null,
      },
    ]),
  );
};

/** Lists where each creature stands inside dungeons and raids. */
const listInstanceSpawns = (dump: Dump, points: readonly OccupiedPoint[]): ReadonlyMap<number, readonly InstanceSpawn[]> => {
  const inside = points.filter(({ place }) => !CONTINENTS.has(place.mapId));
  const movements = findMovements(dump, inside);
  const spawns = inside.flatMap(({ pointId, place, occupants, upShare }) =>
    occupants.map(({ creatureId, share }) => ({
      creatureId,
      spawn: { mapId: place.mapId, x: roundTo(place.x, 1), y: roundTo(place.y, 1), z: roundTo(place.z, 1), count: roundTo(share * upShare, 3), roams: movements.get(pointId) ?? null },
    })),
  );
  return new Map([...Map.groupBy(spawns, ({ creatureId }) => creatureId)].map(([creatureId, list]) => [creatureId, list.map(({ spawn }) => spawn)]));
};

export { CONTINENTS, listCreatures, listInstanceSpawns };
