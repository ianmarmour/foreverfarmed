// NorgannonDB's characters of WoW Forever. Its players recorded them in the new zones, where QuestieDB has none yet.
// https://github.com/zmarotrix/NorgannonDB
import type { PipelineContext } from '../step.ts';
import { getNumber, getTable, getText, parseLuaTable } from './lua.ts';
import { type NpcRecord, readFriends, readSpawns } from './npc.ts';
import { readSource } from './source-file.ts';

/** A character with what only NorgannonDB knows. */
interface NorgannonNpc extends NpcRecord {
  /** How long it takes to come back, or 0 when that is not known. */
  readonly respawnSeconds: number;
}

const FILE = { url: 'https://raw.githubusercontent.com/zmarotrix/NorgannonDB/main/data/npcs.lua', name: 'norgannon/npcs.lua' };
/** A record is `R(1234,"Name",[[minLevel=5,spawns={...}]])`. */
const RECORD = /R\((\d+),("(?:[^"\\]|\\.)*"),\[\[([\s\S]*?)\]\]\)/g;

const readNpc = (name: string, fields: string): NorgannonNpc => {
  const row = parseLuaTable(`{name=${name},${fields}}`);
  return {
    name: getText(row, 'name'),
    minLevel: getNumber(row, 'minLevel'),
    maxLevel: getNumber(row, 'maxLevel'),
    rank: getNumber(row, 'rank'),
    spawns: readSpawns(getTable(row, 'spawns')),
    zoneId: getNumber(row, 'zone'),
    friendlyTo: readFriends(row, 'reaction'),
    factionId: getNumber(row, 'factionTemplate'),
    respawnSeconds: getNumber(row, 'respawn'),
  };
};

const readNorgannonNpcs = async (context: PipelineContext): Promise<ReadonlyMap<number, NorgannonNpc>> => {
  const text = await readSource(FILE, context);
  return new Map([...text.matchAll(RECORD)].map(([, id, name = '', fields = '']) => [Number(id), readNpc(name, fields)]));
};

export { readNorgannonNpcs };
export type { NorgannonNpc };
