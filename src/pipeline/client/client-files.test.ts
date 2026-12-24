import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALES } from '../sources/languages.ts';
import { useTestPipeline } from '../testing/server.ts';
import { isUnchanged, openClientFiles, trackClientFiles } from './client-files.ts';

vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

const context = useTestPipeline();
const TABLES = ['Item', 'AreaTable', 'Map', 'UiMap', 'Lock', 'FactionTemplate', 'ItemAppearance', 'ItemModifiedAppearance', 'ItemSparse', ...[...LOCALES.values()].map((locale) => `ItemSparse.${locale}`)];
const FILE = 'https://wago.tools/api/casc/42';
const FIGHTS = 'https://wago.tools/db2/DungeonEncounter/csv?build=1.60.1.9';

/** Saves the tables that the loot step downloads. */
const saveTables = (build: string): void => {
  const folder = path.join(context.stateFolder, 'src/wago', build);
  fs.mkdirSync(folder, { recursive: true });
  for (const table of TABLES) fs.writeFileSync(path.join(folder, `${table}.csv`), 'ID,WdtFileDataID\n36,4200');
  fs.writeFileSync(path.join(folder, 'complete.json'), JSON.stringify({ hotfixes: true, at: 1 }));
};

beforeEach(() => {
  saveTables('1.60.1.9');
  context.pages.set(FILE, 'walls');
  context.pages.set(FIGHTS, 'ID,MapID,Name\n1,36,Rhahkzor\n2,70,Ironaya');
});

describe('openClientFiles', () => {
  it('downloads a file and a table once', async () => {
    const client = openClientFiles(context);
    expect((await client.readFile(42)).toString()).toBe('walls');
    await openClientFiles(context).readFile(42);
    expect(await client.findRows('DungeonEncounter', 'MapID', 36)).toEqual([{ ID: '1', MapID: '36', Name: 'Rhahkzor' }]);
    await client.findRows('DungeonEncounter', 'MapID', 70);
    expect(context.requests).toEqual([FILE, FIGHTS]);
    expect([client.findMapIndex(36), client.findMapIndex(1)]).toEqual([4200, 0]);
  });

  it('starts over with a new version of the game', async () => {
    await openClientFiles(context).readFile(42);
    saveTables('1.60.1.10');
    const client = openClientFiles(context);
    expect(client.build).toBe('1.60.1.10');
    expect(fs.readdirSync(path.join(context.stateFolder, 'client'))).toEqual(['1.60.1.10']);
    await client.readFile(42);
    expect(context.requests).toEqual([FILE, FILE]);
  });

  it('says which file is missing', async () => {
    await expect(openClientFiles(context).readFile(43)).rejects.toThrow("wago.tools doesn't have the client file 43");
  });
});

describe('trackClientFiles', () => {
  it('lists what was read, and finds changes', async () => {
    const { client, listInputs } = trackClientFiles(openClientFiles(context));
    await client.readFile(42);
    await client.findRows('DungeonEncounter', 'MapID', 36);
    client.findMapIndex(36);
    const inputs = await listInputs();
    expect(inputs.map((input) => input.replace(/=[\da-f]{16}$/, '=#'))).toEqual(['file:42=#', 'rows:DungeonEncounter:MapID:36=#', 'wdt:36=4200']);

    saveTables('1.60.1.10');
    context.pages.set(FIGHTS.replace('.9', '.10'), 'ID,MapID,Name\n1,36,Rhahkzor\n2,70,Archaedas');
    expect(await isUnchanged(openClientFiles(context), inputs)).toBe(true);
    context.pages.set(FIGHTS.replace('.9', '.10'), 'ID,MapID,Name\n1,36,Gilnid');
    expect(await isUnchanged(openClientFiles(context), inputs)).toBe(false);
  });
});
