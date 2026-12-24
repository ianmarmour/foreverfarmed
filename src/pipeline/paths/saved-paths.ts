// Remembers what the paths of each zone were worked out from, because working them out takes minutes.
import crypto from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import type { Tile } from '../client/tiles.ts';
import { readOptionalData, writeData } from '../files.ts';
import type { Attacker } from '../nodes/attackers.ts';
import type { PipelineContext } from '../step.ts';
import type { IndexedSite } from './legs.ts';
import type { ZoneSites } from './zone-files.ts';

/** What was worked out so far, by the name of the paths file, such as `40` or `40.ore`. */
interface SavedPaths {
  /** The version of the game client. */
  readonly build: string;
  /** A hash of everything that the paths depend on. */
  readonly keys: ReadonlyMap<string, string>;
  /** The files that were read from the client, with a hash of each. */
  readonly inputs: ReadonlyMap<string, readonly string[]>;
}

/** What the paths of a zone depend on. */
interface PathFacts {
  readonly zone: ZoneSites;
  readonly tiles: readonly Tile[];
  readonly inputs: readonly string[];
  readonly attackers: readonly Attacker[];
}

/** Bump the first one when the rules change, to work all paths out again, and the second one for only those that go into caves. */
const PATH_RULES = 6;
const CAVE_RULES = 3;

const savedPathsSchema = z.strictObject({
  build: z.string().optional(),
  zones: z.record(z.string(), z.string()).optional(),
  inputs: z.record(z.string(), z.array(z.string()).readonly()).optional(),
});

/** `state/terrain/done.json`. */
const findFile = ({ stateFolder }: PipelineContext): string => path.join(stateFolder, 'terrain/done.json');

const readSavedPaths = (context: PipelineContext): SavedPaths => {
  const { build = '', zones = {}, inputs = {} } = readOptionalData(findFile(context), savedPathsSchema) ?? {};
  return { build, keys: new Map(Object.entries(zones)), inputs: new Map(Object.entries(inputs)) };
};

const writeSavedPaths = ({ build, keys, inputs }: SavedPaths, context: PipelineContext): void =>
  writeData(findFile(context), savedPathsSchema, { build, zones: Object.fromEntries(keys), inputs: Object.fromEntries(inputs) });

/**
 * Creates the key of a zone's paths. It is the same as long as nothing changes that they depend on. The paths name each site
 * by its place in the zone's list, so that place is one of the facts. All paths are worked out again when the order of the
 * facts changes here.
 */
const createPathsKey = ({ zone: { box, sites, hasModels }, tiles, inputs, attackers }: PathFacts): string => {
  const listSite = ({ index, site: { x, y, nodeIds, height } }: IndexedSite): unknown => [index, x, y, nodeIds, ...(height === null ? [] : [height])];
  const facts = [
    PATH_RULES,
    ...(hasModels ? [CAVE_RULES] : []),
    inputs,
    tiles.filter(({ terrainId }) => terrainId > 0).map(({ column, row, terrainId }) => [column, row, terrainId]),
    box,
    sites.map(listSite),
    attackers.map(({ x, y, level, health, isElite, damagePerSecond }) => [x, y, level, health, Number(isElite), damagePerSecond]),
  ];
  return crypto.createHash('sha1').update(JSON.stringify(facts)).digest('hex').slice(0, 16);
};

export { createPathsKey, readSavedPaths, writeSavedPaths };
export type { PathFacts, SavedPaths };
