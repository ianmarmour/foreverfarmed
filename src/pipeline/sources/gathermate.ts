// GatherMate2's data for WoW Forever: where players find plants and veins, from the pins on Wowhead's maps.
// https://github.com/Nevcairiel/GatherMate2_Data
import type { Profession } from '../../schema/gathering.ts';
import type { PipelineContext } from '../step.ts';
import { type LuaTable, type LuaValue, getNumber, getTable, listTables, parseLuaTable } from './lua.ts';
import type { MapPoint } from './npc.ts';
import { readSource } from './source-file.ts';

/** A place where a player found a node. */
interface GatherMatePin extends MapPoint {
  /** GatherMate2's own number for the kind of node. */
  readonly kindId: number;
}

/** What GatherMate2 knows about one profession. */
interface GatherMateData {
  readonly profession: Profession;
  /** The names of each kind of node, its variants included. */
  readonly names: ReadonlyMap<number, readonly string[]>;
  /** The pins on each zone map, by the ID of its picture. */
  readonly pins: ReadonlyMap<number, readonly GatherMatePin[]>;
}

const SITE = 'https://raw.githubusercontent.com/Nevcairiel';
const PROFESSIONS = [
  { profession: 'herbalism', file: 'HerbalismData.lua', section: 'Herb Gathering' },
  { profession: 'mining', file: 'MiningData.lua', section: 'Mining' },
] as const;

/** Unpacks a place: four digits for each coordinate, in hundredths of a percent, and two for the floor. */
const unpackPlace = (packed: number): MapPoint => ({ x: Math.floor(packed / 1e6) / 100, y: (Math.floor(packed / 100) % 10_000) / 100 });

const listPins = (points: LuaTable): readonly GatherMatePin[] =>
  [...points].flatMap(([packed, kindId]) => (typeof packed === 'number' && typeof kindId === 'number' ? [{ ...unpackPlace(packed), kindId }] : []));

/** A kind of node is stored as its number, or as a table with its number and its variants. */
const readKind = (name: string, kind: LuaValue): readonly [kindId: number, names: readonly string[]] => {
  if (!(kind instanceof Map)) return [Number(kind), [name]];
  const variants = [...getTable(kind, 'variants').values()].filter((variant) => typeof variant === 'string');
  return [getNumber(kind, 'id'), [name, ...variants]];
};

const readNames = (constants: string, section: string): ReadonlyMap<number, readonly string[]> => {
  const start = constants.indexOf(`["${section}"] = {`);
  if (start < 0) throw new Error(`GatherMate2 has no names for ${section} any more.`);
  const kinds = [...parseLuaTable(constants, start)].map(([name, kind]) => readKind(String(name), kind));
  return new Map([...Map.groupBy(kinds, ([kindId]) => kindId)].map(([kindId, same]) => [kindId, same.flatMap(([, names]) => names)]));
};

const readGatherMate = async (context: PipelineContext): Promise<readonly GatherMateData[]> => {
  const constants = await readSource({ url: `${SITE}/GatherMate2/master/Constants.lua`, name: 'gathermate/Constants.lua' }, context);
  const data: GatherMateData[] = [];
  for (const { profession, file, section } of PROFESSIONS) {
    const text = await readSource({ url: `${SITE}/GatherMate2_Data/master/forever/${file}`, name: `gathermate/${file}` }, context);
    const zones = listTables(parseLuaTable(text)).map(([pictureId, points]) => [pictureId, listPins(points)] as const);
    data.push({ profession, names: readNames(constants, section), pins: new Map(zones) });
  }
  return data;
};

export { readGatherMate, unpackPlace };
export type { GatherMateData, GatherMatePin };
