// Every character that the add-ons know, with both add-ons' data put together.
import type { NorgannonNpc } from '../sources/norgannon.ts';
import type { NpcRecord, Spawns } from '../sources/npc.ts';
import type { QuestieNpc } from '../sources/questie.ts';

/** A character with its title, such as `Innkeeper`, or an empty text. */
interface KnownNpc extends NpcRecord {
  readonly title: string;
}

const countSpawns = (spawns: Spawns | undefined): number => [...(spawns?.values() ?? [])].reduce((count, points) => count + points.length, 0);

/** Fills what QuestieDB doesn't know about a character with what NorgannonDB does. */
const mergeNpc = (first: QuestieNpc | undefined, second: NorgannonNpc): KnownNpc => ({
  name: first?.name || second.name,
  minLevel: first?.minLevel || second.minLevel,
  maxLevel: first?.maxLevel || second.maxLevel,
  rank: first?.rank || second.rank,
  spawns: second.spawns,
  zoneId: first?.zoneId || second.zoneId,
  friendlyTo: first?.friendlyTo ?? second.friendlyTo,
  factionId: first?.factionId || second.factionId,
  title: first?.title ?? '',
});

/** NorgannonDB counts for a character only where it has places and QuestieDB has none, such as every mob of the new zones. */
const mergeNpcs = (questie: ReadonlyMap<number, QuestieNpc>, norgannon: ReadonlyMap<number, NorgannonNpc>): ReadonlyMap<number, KnownNpc> => {
  const missing = [...norgannon].filter(([mobId, { spawns }]) => countSpawns(questie.get(mobId)?.spawns) === 0 && countSpawns(spawns) > 0);
  return new Map<number, KnownNpc>([...questie, ...missing.map(([mobId, npc]) => [mobId, mergeNpc(questie.get(mobId), npc)] as const)]);
};

export { countSpawns, mergeNpcs };
export type { KnownNpc };
