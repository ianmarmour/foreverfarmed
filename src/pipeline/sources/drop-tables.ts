// Loot that players recorded in WoW Forever, from Forever Drop Tables. https://github.com/valcheffnet/DropTables
import { z } from 'zod';
import { sumBy } from '../../domain/statistics.ts';
import { createTable } from '../../schema/codec.ts';
import type { PipelineContext } from '../step.ts';
import { readSource } from './source-file.ts';

const DATABASE = 'https://raw.githubusercontent.com/valcheffnet/DropTables/main/data';

/** One mob's kills are in a bucket for each of its levels. */
const mobSchema = z.object({ buckets: z.record(z.string(), z.object({ kills: z.number().optional() })).optional() });
const dropTablesSchema = z.object({ mobs: createTable(mobSchema) });

/** How many kills of each mob players recorded, by mob ID. */
const readRecordedKills = async (context: PipelineContext): Promise<ReadonlyMap<number, number>> => {
  const text = await readSource({ url: `${DATABASE}/shared.json`, name: 'droptables/shared.json' }, context);
  const { mobs } = dropTablesSchema.parse(JSON.parse(text));
  return new Map([...mobs].map(([mobId, { buckets }]) => [mobId, sumBy(Object.values(buckets ?? {}), ({ kills }) => kills ?? 0)]));
};

export { readRecordedKills };
