// Every kind of plant and vein, with the skill it needs.
import { findMedian } from '../../domain/statistics.ts';
import type { NodeType, NodeYield, Profession } from '../../schema/gathering.ts';
import { roundTo } from '../round.ts';
import type { ClassicLoot, ClassicWorld } from '../sources/classic.ts';
import type { NodeGathers } from '../sources/eg-link.ts';
import type { QuestieObject } from '../sources/questie.ts';
import { type Row, readNumber } from '../table.ts';
import { NEW_NODES } from './new-nodes.ts';
import { type RecordedObjects, countRolls, listYields } from './yields.ts';

/** What a player needs to open something. */
interface GatheringLock {
  readonly profession: Profession;
  readonly skill: number;
}

/** What the kinds of node are worked out from. */
interface TypeSources {
  readonly world: ClassicWorld;
  readonly locks: readonly Row[];
  readonly objects: ReadonlyMap<number, QuestieObject>;
  readonly recorded: RecordedObjects;
  /** Players' gathers on the newest versions of the game. */
  readonly gathers: readonly (readonly NodeGathers[])[];
}

const USUAL_RESPAWN = 300;
/** A lock has up to eight ways to open it. Type 2 is a skill, and its index is the skill's number. */
const LOCK_PLACES = [0, 1, 2, 3, 4, 5, 6, 7];
const SKILL_LOCK = 2;
const LOCK_SKILLS: ReadonlyMap<number, Profession> = new Map([[2, 'herbalism'], [3, 'mining']]);

const readLock = (row: Row): GatheringLock | null => {
  for (const place of LOCK_PLACES) {
    const profession = LOCK_SKILLS.get(readNumber(row, `_Index_${place}`));
    if (profession && readNumber(row, `Type_${place}`) === SKILL_LOCK) return { profession, skill: readNumber(row, `Skill_${place}`) };
  }
  return null;
};

const listClassicYields = (loot: ClassicLoot): readonly NodeYield[] =>
  [...loot]
    .filter(([, { chance }]) => chance > 0)
    .map(([itemId, { chance, count }]) => ({ itemId, chance: roundTo(chance * 100, 2), units: roundTo(count, 3), amounts: null }))
    .toSorted((first, second) => second.chance - first.chance);

/**
 * The kinds of node of the 1.12 game with what that gave. A lock that needs no skill is on a quest object, such as the
 * Serpentbloom of the Wailing Caverns.
 */
const listClassicTypes = ({ world, locks, objects }: TypeSources): ReadonlyMap<number, NodeType> => {
  const lockById = new Map(locks.map((row) => [readNumber(row, 'ID'), readLock(row)]));
  const types = new Map<number, NodeType>();
  for (const [nodeId, { name, loot, lockId, uses }] of world.objects) {
    const lock = lockById.get(lockId);
    if (!lock || lock.skill === 0) continue;
    const respawns = world.objectSpawns.get(nodeId)?.map(({ respawnSeconds }) => respawnSeconds) ?? [];
    types.set(nodeId, {
      ...lock,
      name: objects.get(nodeId)?.name || name,
      yields: listClassicYields(loot),
      respawnSeconds: findMedian(respawns) ?? USUAL_RESPAWN,
      gathers: roundTo((uses[0] + uses[1]) / 2, 2),
    });
  }
  return types;
};

/** The new nodes. A vein takes as many swings as the best one of the 1.12 game. */
const listNewTypes = (types: ReadonlyMap<number, NodeType>): readonly (readonly [nodeId: number, type: NodeType, objectId: number])[] => {
  const swings = [...types.values()].find(({ name }) => name === 'Rich Thorium Vein')?.gathers ?? 1;
  return NEW_NODES.map(({ nodeId, objectId, name, profession, skill }) => [
    nodeId,
    { name, profession, skill, yields: [], respawnSeconds: USUAL_RESPAWN, gathers: profession === 'mining' ? swings : 1 },
    objectId,
  ]);
};

/** Every kind of node with what it gives today, the new ones last. */
const listNodeTypes = (sources: TypeSources): ReadonlyMap<number, NodeType> => {
  const types = listClassicTypes(sources);
  const rolls = countRolls(sources.gathers, types);
  const known = [...types].map(([nodeId, type]) => [nodeId, type, nodeId] as const);
  return new Map([...known, ...listNewTypes(types)].map(([nodeId, type, objectId]) => [nodeId, { ...type, yields: listYields(type, objectId, sources.recorded, rolls) }]));
};

export { listNodeTypes };
export type { TypeSources };
