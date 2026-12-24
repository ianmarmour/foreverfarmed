// Remembers what the loops of each zone were found with, because finding them takes minutes.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { type NodeCatalog, type Profession, nodeCatalogSchema } from '../../schema/gathering.ts';
import { readOptionalData, writeData } from '../files.ts';
import type { PipelineContext } from '../step.ts';
import { SKILLS } from './zone-loops.ts';

/** Creates the key of a zone's loops. */
type CreateLoopsKey = (zoneId: number, profession: Profession, pathsFile: string) => string;

/** Raise it when a change here gives other loops, to find all of them again. */
const LOOP_RULES = 1;

const savedLoopsSchema = z.record(z.string(), z.string());

/** `state/terrain/loops.json`: the key of each zone's loops, by zone ID, with `ore ` before it for ores. */
const findFile = ({ stateFolder }: PipelineContext): string => path.join(stateFolder, 'terrain/loops.json');

const readSavedLoops = (context: PipelineContext): Readonly<Record<string, string>> => readOptionalData(findFile(context), savedLoopsSchema) ?? {};

/** Adds keys to the saved ones. Another process may have saved some in the meantime. */
const saveLoops = (keys: ReadonlyMap<string, string>, context: PipelineContext): void =>
  writeData(findFile(context), savedLoopsSchema, { ...readSavedLoops(context), ...Object.fromEntries(keys) });

/**
 * Creates the function that hashes everything that a zone's loops depend on, except for prices. The herbs of a zone don't
 * change the key of its ores, and the ores don't change that of its herbs. All loops are found again when the order of the
 * facts changes here.
 */
const createKeyMaker = (catalog: NodeCatalog): CreateLoopsKey => {
  const { types, zones } = nodeCatalogSchema.encode(catalog);
  return (zoneId, profession, pathsFile) => {
    const zone = zones[zoneId];
    const nodeIds = [...new Set(zone?.sites.flatMap(([, , ids]) => ids))]
      .filter((nodeId) => catalog.types.get(nodeId)?.profession === profession)
      .sort((first, second) => first - second);
    const sites = zone?.sites.map((site) => (site[2].some((nodeId) => nodeIds.includes(nodeId)) ? site : 0));
    return crypto
      .createHash('sha1')
      .update(`loops ${LOOP_RULES}`)
      .update(JSON.stringify([zone?.box, sites, nodeIds.map((nodeId) => [zone?.up[nodeId], zone?.pools?.[nodeId], types[nodeId]])]))
      .update(fs.readFileSync(pathsFile))
      .update(JSON.stringify(SKILLS[profession]))
      .digest('hex')
      .slice(0, 16);
  };
};

export { createKeyMaker, readSavedLoops, saveLoops };
export type { CreateLoopsKey };
