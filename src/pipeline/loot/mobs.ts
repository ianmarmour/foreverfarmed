// Makes the row of every mob with loot: its name, how strong it is, where it lives, and how often it comes back.
import type { LevelRange, Mob, MobRank } from '../../schema/mob.ts';
import { isEliteRank } from '../level-lookup.ts';
import { roundTo } from '../round.ts';
import type { Findings } from '../sources/all-the-things/database.ts';
import type { ClassicCreature } from '../sources/classic.ts';
import type { RecordedMob } from '../sources/drop-tables.ts';
import type { NorgannonNpc } from '../sources/norgannon.ts';
import type { QuestieNpc } from '../sources/questie.ts';
import type { WowheadRecord } from '../sources/wowhead.ts';
import { isSummoned } from '../summoned.ts';
import { createDamageGuess } from '../typical-damage.ts';
import type { NewNames } from './new-names.ts';
import { type KnownNpc, countSpawns } from './npcs.ts';
import type { PlaceFinder } from './places.ts';
import type { MobLoot } from './pools/pools.ts';
import { isSingleMob } from './single-mobs.ts';

/** What the rows are made from. */
interface MobSources {
  readonly questie: ReadonlyMap<number, QuestieNpc>;
  readonly norgannon: ReadonlyMap<number, NorgannonNpc>;
  /** Both add-ons' characters put together. */
  readonly npcs: ReadonlyMap<number, KnownNpc>;
  readonly creatures: ReadonlyMap<number, ClassicCreature>;
  readonly recorded: ReadonlyMap<number, RecordedMob>;
  readonly pages: ReadonlyMap<number, WowheadRecord>;
  readonly findings: Pick<Findings, 'creatures' | 'singleTargets'>;
  readonly newNames: Pick<NewNames, 'mobs'>;
  /** The names in the files of the new dungeons. */
  readonly dungeonNames: ReadonlyMap<number, string>;
  readonly findPlace: PlaceFinder['find'];
}

/** What the sources know about one mob. */
interface MobFacts {
  readonly npc: KnownNpc | undefined;
  readonly creature: ClassicCreature | undefined;
  readonly mob: RecordedMob | undefined;
  readonly page: WowheadRecord | undefined;
}

type SpawnFacts = Pick<Mob, 'spawnCount' | 'spawnsUp' | 'respawnSeconds'>;

const RANKS: readonly MobRank[] = ['normal', 'elite', 'rareElite', 'boss', 'rare'];
const RARE_ELITE = 2;
/** From this level on, the game shows a skull in place of the level. */
const SKULL_LEVEL = 63;
/** A mob without a name counts when this many players recorded it. */
const ENOUGH_RECORDERS = 4;
/** Characters that only the game's makers use. */
const HIDDEN_NPC = /\(Only GM|\[DNT\]|\[UNUSED\]|\bUNUSED\b|zzOLD|DEPRECATED|\[PH\]|\bTrigger\b|\bDummy\b|\bTEST\b|Waypoint|Spawn Point/i;
const TITLE = / <.*>$/;
/** The row of a mob has its likeliest drops, up to this many. */
const TOP_DROPS = { count: 60, leastChance: 0.1 };
/** What players report where the sources are wrong. NorgannonDB has several places for one mob that walks about. */
const REPORTED_SPAWNS: ReadonlyMap<number, SpawnFacts> = new Map([
  // Ghostfang Alpha of Mount Hyjal: there is one, and it is back 8 minutes after it dies.
  [249225, { spawnCount: 1, spawnsUp: 1, respawnSeconds: 480 }],
]);

/** A mob's name from the first source that has one. It is empty for a mob that many players recorded by its number only. */
const findName = (mobId: number, { npc, mob, page }: MobFacts, sources: MobSources): string | null =>
  npc?.name ||
  sources.newNames.mobs.get(mobId)?.en ||
  mob?.name ||
  sources.findings.creatures.get(mobId)?.name ||
  sources.norgannon.get(mobId)?.name ||
  sources.dungeonNames.get(mobId) ||
  page?.name.replace(TITLE, '') ||
  ((mob?.recorders.size ?? 0) >= ENOUGH_RECORDERS ? '' : null);

const findLevels = ({ npc, mob, page }: MobFacts): LevelRange => {
  const low = mob?.levels?.[0] || npc?.minLevel || page?.levels?.[0] || 0;
  return { low, high: mob?.levels?.[1] || npc?.maxLevel || page?.levels?.[1] || low };
};

/**
 * How many spawns there are, and how many are up at once. The 1.12 game says how many of its own are, and more places in
 * WoW Forever count too. For a new mob every place counts, unless it is a rare or a boss, which has one place at a time, or
 * there is only one of it.
 */
const findSpawns = (mobId: number, { npc, creature, mob }: MobFacts, rank: number, { norgannon, findings: { singleTargets } }: MobSources): SpawnFacts => {
  const reported = REPORTED_SPAWNS.get(mobId);
  if (reported) return reported;
  const spawnCount = Math.max(creature?.spawnCount ?? 0, countSpawns(npc?.spawns));
  const respawnSeconds = creature?.respawnSeconds ?? (norgannon.get(mobId)?.respawnSeconds || null);
  if (!creature && spawnCount > 1 && rank < RARE_ELITE && isSingleMob(mobId, { recorded: mob, singleTargets })) return { spawnCount: 1, spawnsUp: 1, respawnSeconds };
  if (!creature?.spawnsUp) return { spawnCount, spawnsUp: rank >= RARE_ELITE ? 1 : spawnCount, respawnSeconds };
  const growth = creature.spawnCount > 0 && rank < RARE_ELITE ? Math.max(1, spawnCount / creature.spawnCount) : 1;
  return { spawnCount, spawnsUp: roundTo(creature.spawnsUp * growth, 2), respawnSeconds };
};

const findCoin = ({ recording }: MobLoot, creature: ClassicCreature | undefined): Pick<Mob, 'coin' | 'isCoinMeasured'> => {
  if (recording && recording.coin !== null) return { coin: Math.round(recording.coin * recording.lootShare), isCoinMeasured: true };
  const [least, most] = creature?.coin ?? [0, 0];
  return { coin: Math.round((least + most) / 2), isCoinMeasured: false };
};

/** The rows of the mobs that drop something. Some still have no name or no place. */
const createMobs = (sources: MobSources, loot: ReadonlyMap<number, MobLoot>): readonly Mob[] => {
  const guessDamage = createDamageGuess(sources.creatures);
  return [...loot].flatMap(([mobId, mobLoot]): Mob[] => {
    const facts: MobFacts = { npc: sources.npcs.get(mobId), creature: sources.creatures.get(mobId), mob: sources.recorded.get(mobId), page: sources.pages.get(mobId) };
    const { npc, creature, page } = facts;
    const name = findName(mobId, facts, sources);
    if (mobLoot.drops.length === 0 || name === null || HIDDEN_NPC.test(name) || HIDDEN_NPC.test(npc?.title ?? '')) return [];
    const { name: place, kind: placeKind } = sources.findPlace(mobId);
    const levels = findLevels(facts);
    const rank = npc?.rank || creature?.rank || (page?.rank ?? 0);
    return [{
      ...findSpawns(mobId, facts, rank, sources),
      ...findCoin(mobLoot, creature),
      id: mobId,
      name,
      levels,
      rank: RANKS[rank] ?? 'normal',
      place,
      placeKind,
      spawnGap: creature?.gap ?? null,
      health: creature?.health ?? null,
      damagePerSecond: creature?.damagePerSecond ?? (levels.high > 0 ? guessDamage(levels.high, isEliteRank(rank)) : 0),
      corpsesSeen: mobLoot.recording?.corpses ?? 0,
      topDrops: mobLoot.drops.filter(({ chance, isQuestOnly }) => chance >= TOP_DROPS.leastChance || isQuestOnly).slice(0, TOP_DROPS.count),
      dropCount: mobLoot.drops.length,
      // A character that helps both factions is a neutral one, such as a beast. Anyone can kill it.
      isFactionNpc: npc?.friendlyTo === 'A' || npc?.friendlyTo === 'H',
      isEventOnly: creature?.isEventOnly ?? false,
      isSummoned: isSummoned({ creature, questie: sources.questie.get(mobId), norgannon: sources.norgannon.get(mobId) }),
      isNew: !creature && !sources.questie.has(mobId),
      isSkinnable: mobLoot.skins.length > 0,
      isSkullLevel: levels.high >= SKULL_LEVEL || (npc?.maxLevel ?? 0) >= SKULL_LEVEL,
      isEstimated: false,
    }];
  });
};

export { createMobs };
export type { MobSources };
