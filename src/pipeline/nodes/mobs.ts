// Every mob near level 60 in the open world, with how hard it is to fight and whether it attacks players.
import { type LevelLookup, createLevelLookup, isEliteRank } from '../level-lookup.ts';
import type { ClassicCreature } from '../sources/classic.ts';
import type { NorgannonNpc } from '../sources/norgannon.ts';
import type { NpcRecord, Spawns } from '../sources/npc.ts';
import type { QuestieNpc } from '../sources/questie.ts';
import { type Row, readNumber } from '../table.ts';

/** What the mobs are worked out from. */
interface MobSources {
  readonly questie: ReadonlyMap<number, QuestieNpc>;
  readonly norgannon: ReadonlyMap<number, NorgannonNpc>;
  readonly creatures: ReadonlyMap<number, ClassicCreature>;
}

/** The client's tables that say who attacks whom, and where. */
interface FactionSources {
  readonly factions: readonly Row[];
  readonly areas: readonly Row[];
}

/** A mob with both add-ons' data put together. */
interface OpenWorldMob {
  readonly mobId: number;
  readonly level: number;
  readonly health: number;
  readonly damagePerSecond: number;
  readonly isElite: boolean;
  readonly factionId: number;
  readonly spawns: Spawns;
}

/** Mobs under this level are gray to a player of level 60 and leave them alone. */
const LEAST_LEVEL = 48;
/** Higher ones are raid bosses that someone saw outside of their raid. */
const MOST_LEVEL = 63;
const ELITE_HEALTH = 3;
const HEALTH_A_LEVEL = 50;
const USUAL_DAMAGE = { normal: 20, elite: 60 };
/** The bits of the client's faction table for who is an enemy: every player, the Alliance, and the Horde. */
const ENEMY = { players: 1, alliance: 2, horde: 4 };
const CITY_FLAG = 0x100;

/** The places of a mob. QuestieDB's count where it has any. */
const pickSpawns = (questie: NpcRecord | undefined, norgannon: NpcRecord | undefined): Spawns =>
  questie && questie.spawns.size > 0 ? questie.spawns : (norgannon?.spawns ?? new Map());

const listMobIds = ({ questie, norgannon }: Pick<MobSources, 'questie' | 'norgannon'>): ReadonlySet<number> => new Set([...questie.keys(), ...norgannon.keys()]);

/** The places of every mob, whatever its level. */
const listMobSpawns = ({ questie, norgannon }: MobSources): ReadonlyMap<number, Spawns> =>
  new Map([...listMobIds({ questie, norgannon })].map((mobId) => [mobId, pickSpawns(questie.get(mobId), norgannon.get(mobId))]));

const createHealthLookup = (questie: ReadonlyMap<number, QuestieNpc>): LevelLookup =>
  createLevelLookup([...questie.values()].filter(({ health, maxLevel }) => health > 0 && maxLevel > 0).map(({ health, maxLevel, rank }) => ({ level: maxLevel, isElite: isEliteRank(rank), value: health })));

const createDamageLookup = (creatures: ReadonlyMap<number, ClassicCreature>): LevelLookup =>
  createLevelLookup([...creatures.values()].flatMap(({ damagePerSecond, level, rank }) => (damagePerSecond && level ? [{ level, isElite: isEliteRank(rank), value: damagePerSecond }] : [])));

/** The mobs near level 60 that help neither the Alliance nor the Horde. */
const listOpenWorldMobs = (sources: MobSources): readonly OpenWorldMob[] => {
  const { questie, norgannon, creatures } = sources;
  const findHealth = createHealthLookup(questie);
  const findDamage = createDamageLookup(creatures);
  const guessHealth = (level: number, isElite: boolean): number =>
    findHealth(level, isElite) ?? (isElite ? ELITE_HEALTH * (findHealth(level, false) ?? HEALTH_A_LEVEL * level) : HEALTH_A_LEVEL * level);
  return [...listMobIds(sources)].flatMap((mobId): OpenWorldMob[] => {
    const [first, second] = [questie.get(mobId), norgannon.get(mobId)];
    if (first?.friendlyTo ?? second?.friendlyTo) return [];
    const minLevel = first?.minLevel || second?.minLevel || 0;
    const maxLevel = first?.maxLevel || second?.maxLevel || minLevel;
    const level = Math.round((minLevel + maxLevel) / 2);
    if (level < LEAST_LEVEL || maxLevel > MOST_LEVEL) return [];
    const isElite = isEliteRank(first?.rank || second?.rank || 0);
    return [{
      mobId,
      level,
      health: first?.health || guessHealth(maxLevel, isElite),
      damagePerSecond: creatures.get(mobId)?.damagePerSecond ?? findDamage(level, isElite) ?? (isElite ? USUAL_DAMAGE.elite : USUAL_DAMAGE.normal),
      isElite,
      factionId: first?.factionId || second?.factionId || 0,
      spawns: pickSpawns(first, second),
    }];
  });
};

/**
 * Tells whether a faction attacks every player in a zone. Most mobs of the new zones have no faction yet. They are taken to
 * attack, except in a capital city, where they are new vendors.
 */
const createAttackCheck = ({ factions, areas }: FactionSources): ((factionId: number, zoneId: number) => boolean) => {
  const enemies = new Map(factions.map((row) => [readNumber(row, 'ID'), readNumber(row, 'EnemyGroup')]));
  const cities = new Set(areas.filter((row) => (readNumber(row, 'Flags_0') & CITY_FLAG) !== 0).map((row) => readNumber(row, 'ID')));
  return (factionId, zoneId) => {
    const enemy = enemies.get(factionId);
    if (enemy === undefined) return !cities.has(zoneId);
    return (enemy & ENEMY.players) !== 0 || ((enemy & ENEMY.alliance) !== 0 && (enemy & ENEMY.horde) !== 0);
  };
};

export { createAttackCheck, listMobSpawns, listOpenWorldMobs };
export type { FactionSources, MobSources, OpenWorldMob };
