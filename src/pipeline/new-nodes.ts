// The plants and veins that only WoW Forever has.
import type { Profession } from '../schema/gathering.ts';

/** A kind of node that the 1.12 game doesn't have. It grows in Mount Hyjal. */
interface NewNode {
  /** The ID that the site gives it, which is below zero so that it never meets one of the game's. */
  readonly nodeId: number;
  /** The game's own ID for it. */
  readonly objectId: number;
  readonly name: string;
  readonly profession: Profession;
  readonly skill: number;
}

const NEW_NODES: readonly NewNode[] = [
  { nodeId: -4401, objectId: 566786, name: 'Demonsage', profession: 'herbalism', skill: 300 },
  { nodeId: -4402, objectId: 566788, name: 'Marefoil', profession: 'herbalism', skill: 300 },
  { nodeId: -4201, objectId: 566779, name: 'Heavy Thorium Vein', profession: 'mining', skill: 300 },
];

/** Finds the new node that GatherMate2 has under a number. The ID on this site is that number below zero. */
const findNewNode = (kindId: number): NewNode | undefined => NEW_NODES.find(({ nodeId }) => nodeId === -kindId);

export { NEW_NODES, findNewNode };
export type { NewNode };
