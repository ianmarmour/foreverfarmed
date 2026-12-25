import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { useTestPipeline } from '../testing/server.ts';
import { createDumpTable, readDump } from './dump.ts';

const { stateFolder } = useTestPipeline();
const file = path.join(stateFolder, 'classic.sql.gz');
const SQL = [
  'CREATE TABLE `item_template` (',
  "  `entry` mediumint(8) unsigned NOT NULL DEFAULT '0',",
  "  `name` varchar(255) NOT NULL DEFAULT '',",
  "  `price` float NOT NULL DEFAULT '0',",
  '  `note` text,',
  '  PRIMARY KEY (`entry`)',
  ') ENGINE=MyISAM;',
  "INSERT INTO `item_template` VALUES (1,'Tor\\'gan''s Axe (old), new',-1.5,NULL),(2,'',12,'a\\nb');",
  "INSERT INTO `item_template` VALUES (3,'Cloth',0.25,'');",
  'CREATE TABLE `creature` (',
  '  `guid` int(10) unsigned NOT NULL,',
  ') ENGINE=MyISAM;',
  'INSERT INTO `creature` VALUES (7);',
].join('\n');
const items = createDumpTable('item_template', { entry: z.number(), name: z.string(), price: z.number(), note: z.string().nullable() }, ({ entry, ...rest }) => ({ itemId: entry, ...rest }));

beforeEach(() => {
  fs.mkdirSync(stateFolder, { recursive: true });
  fs.writeFileSync(file, zlib.gzipSync(SQL));
});

describe('readDump', () => {
  it('reads the rows of a table', async () => {
    const dump = await readDump(file, [items]);
    expect(dump.getRows(items)).toEqual([
      { itemId: 1, name: "Tor'gan's Axe (old), new", price: -1.5, note: null },
      { itemId: 2, name: '', price: 12, note: 'a\nb' },
      { itemId: 3, name: 'Cloth', price: 0.25, note: '' },
    ]);
  });

  it('keeps only the wanted columns, whatever their order', async () => {
    const prices = createDumpTable('item_template', { price: z.number(), entry: z.number() }, (row) => row);
    expect((await readDump(file, [prices])).getRows(prices)[0]).toEqual({ price: -1.5, entry: 1 });
  });

  it('fails when a column is missing', async () => {
    const wrong = createDumpTable('creature', { id: z.number() }, (row) => row);
    await expect(readDump(file, [wrong])).rejects.toThrow('There is no column id.');
  });

  it('fails for a table that was not asked for', async () => {
    const dump = await readDump(file, []);
    expect(() => dump.getRows(items)).toThrow('The table item_template was not read.');
  });
});
