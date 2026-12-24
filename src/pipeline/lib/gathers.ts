/**
 * What players gathered from each herb and ore node in Forever, as Wowhead recorded it (source/wowhead.json).
 */
import path from 'node:path';
import type { WowheadFile, WowheadTable } from '../../shared/types.d.ts';
import { ROOT, readJson } from './util.ts';

/** Nodes only Forever has, which grow in Mount Hyjal: the game's object -> [name, herb or ore, skill, GatherMate2's id]. */
export const FOREVER_NODES: Record<string, [name: string, kind: 'h' | 'o', skill: number, gatherMate: number]> = {
  566786: ['Demonsage', 'h', 300, 4401],
  566788: ['Marefoil', 'h', 300, 4402],
  566779: ['Heavy Thorium Vein', 'o', 300, 4201],
};
export const WH = readJson<WowheadFile>(path.join(ROOT, 'source', 'wowhead.json'), {});
/** The recorded gathers of a node, or of the one it's a local copy of: "Ooze Covered Thorium Vein" is a Small Thorium Vein. */
export function gathersOf(object: number | string, name: string): WowheadTable | undefined {
  const plain = name.replace('Ooze Covered Thorium', 'Small Thorium').replace('Ooze Covered ', '');
  return WH[`object:${object}`]?.drops ?? Object.entries(WH).find(([key, w]) => key.startsWith('object:') && w.name === plain && w.drops)?.[1].drops;
}
