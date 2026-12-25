// Tells the mobs that stand somewhere by themselves from those that only come when a player or a quest summons them.
import type { ClassicCreature } from './sources/classic.ts';
import type { NorgannonNpc } from './sources/norgannon.ts';
import type { QuestieNpc } from './sources/questie.ts';

/** What the sources know about one mob. */
interface MobRecords {
  readonly creature: ClassicCreature | undefined;
  readonly questie: QuestieNpc | undefined;
  readonly norgannon: NorgannonNpc | undefined;
}

/** The game's numbers for a rare elite and a rare, which come back by themselves after hours. */
const RARE_RANKS: ReadonlySet<number> = new Set([2, 4]);
/** Thirty days. NorgannonDB has a far longer respawn for mobs that never come back by themselves. */
const LONGEST_RESPAWN = 30 * 24 * 60 * 60;

/**
 * Whether a mob only comes when it is summoned. The 1.12 game knows such a mob without a spawn. It lacks the spawns of some
 * others too, but for those QuestieDB has places, or NorgannonDB has how soon they come back. NorgannonDB's places alone say
 * nothing, because it also has the spots where mobs are summoned.
 */
const isSummoned = ({ creature, questie, norgannon }: MobRecords): boolean => {
  if (!creature || creature.spawnCount > 0 || RARE_RANKS.has(creature.rank)) return false;
  const respawnSeconds = norgannon?.respawnSeconds ?? 0;
  return (questie?.spawns.size ?? 0) === 0 && (respawnSeconds === 0 || respawnSeconds > LONGEST_RESPAWN);
};

export { isSummoned };
