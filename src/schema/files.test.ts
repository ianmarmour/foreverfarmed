import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { iconSheetsSchema, lootVersionSchema, tooltipsSchema, translatedNamesSchema, zoneMapsSchema } from './catalog.ts';
import { dungeonFloorsSchema, dungeonMapSchema } from './dungeon-map.ts';
import { dungeonLootSchema, dungeonRunsSchema, dungeonsSchema, realExchangeSchema, recordedTimesSchema } from './dungeon.ts';
import { nodeCatalogSchema } from './gathering.ts';
import { itemsSchema } from './item.ts';
import { loopIndexSchema, loopPathsSchema } from './loop.ts';
import { categoriesSchema, houseMarketSchema, metaSchema } from './market.ts';
import { lootPoolsSchema, mobsSchema } from './mob.ts';
import { pullTableSchema } from './pull.ts';

/** Set DATA_FOLDER to check a full copy of the data in place of the test data. */
const FOLDER = path.resolve(process.env.DATA_FOLDER ?? path.join(import.meta.dirname, '../../tst/fixture'));

const SCHEMAS: readonly (readonly [RegExp, z.ZodType])[] = [
  [/^meta\.json$/, metaSchema],
  [/^h\/.+\.json$/, houseMarketSchema],
  [/^loot\/version\.json$/, lootVersionSchema],
  [/^loot\/categories\.json$/, categoriesSchema],
  [/^loot\/items\.json$/, itemsSchema],
  [/^loot\/mobs\.json$/, mobsSchema],
  [/^loot\/pool\/\d+\.json$/, lootPoolsSchema],
  [/^loot\/names\/\w+\.json$/, translatedNamesSchema],
  [/^icons\.json$/, iconSheetsSchema],
  [/^maps\.json$/, zoneMapsSchema],
  [/^tips\/\w+\/\d+\.json$/, tooltipsSchema],
  [/^fights\.json$/, pullTableSchema],
  [/^nodes\.json$/, nodeCatalogSchema],
  [/^routes\/(ore\/)?index\.json$/, loopIndexSchema],
  [/^routes\/(ore\/)?\d+\.json$/, loopPathsSchema],
  [/^dungeons\.json$/, dungeonsSchema],
  [/^dungeon-runs\.json$/, dungeonRunsSchema],
  [/^dungeon-times\.json$/, recordedTimesSchema],
  [/^dungeon-pools\.json$/, dungeonLootSchema],
  [/^reals\.json$/, realExchangeSchema],
  [/^dungeon-maps\/[\w-]+\.json$/, dungeonMapSchema],
  [/^dungeon-maps\/[\w-]+\.floors\.json$/, dungeonFloorsSchema],
];

const files = fs.readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.json') && !file.startsWith('paths/'));

describe('data files', () => {
  it('include at least one of every kind', () => {
    const missing = SCHEMAS.filter(([pattern]) => !files.some((file) => pattern.test(file)));

    expect(missing.map(([pattern]) => pattern.source)).toEqual([]);
  });

  it.each(files)('%s is the same after decoding and encoding', (file) => {
    const schema = SCHEMAS.find(([pattern]) => pattern.test(file))?.[1];
    const stored: unknown = JSON.parse(fs.readFileSync(path.join(FOLDER, file), 'utf8'));

    expect(schema?.encode(schema.parse(stored))).toEqual(stored);
  });
});
