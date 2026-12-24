import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTestPipeline } from '../testing/server.ts';
import { findClientTables, readClientTable, updateClientTables } from './client-tables.ts';
import { LOCALES } from './languages.ts';

vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

const TABLES = ['Item', 'AreaTable', 'Map', 'UiMap', 'Lock', 'FactionTemplate', 'ItemAppearance', 'ItemModifiedAppearance'];
const context = useTestPipeline();

/** Puts every table of a version on the server. */
const publishBuild = (build: string): void => {
  const address = (table: string, locale = ''): string => `https://wago.tools/db2/${table}/csv?build=${build}${locale ? `&locale=${locale}` : ''}&useHotfixes`;
  context.pages.set('https://wago.tools/api/builds', JSON.stringify({ wowf: [{ version: build }] }));
  for (const table of TABLES) context.pages.set(address(table), `ID,Build\n1,${build}`);
  for (const locale of ['', ...LOCALES.values()]) context.pages.set(address('ItemSparse', locale), `ID,Locale\n1,${locale}`);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('updateClientTables', () => {
  it('downloads every table once a day', async () => {
    publishBuild('1.60.1.5');
    const tables = await updateClientTables(context);
    expect(readClientTable(tables, 'Lock')).toEqual([{ ID: '1', Build: '1.60.1.5' }]);
    expect(readClientTable(tables, 'ItemSparse', { locale: 'deDE' })).toEqual([{ ID: '1', Locale: 'deDE' }]);
    expect(readClientTable(tables, 'ItemSparse', { locale: 'deDE', columns: ['Locale'] })).toEqual([{ Locale: 'deDE' }]);
    expect(findClientTables(context)).toEqual(tables);
    expect(context.requests).toHaveLength(18);

    await updateClientTables(context);
    expect(context.requests).toHaveLength(19);
    vi.setSystemTime(new Date('2026-12-25T12:00:00Z'));
    await updateClientTables(context);
    expect(context.requests).toHaveLength(37);
  });

  it('replaces the tables of an older version', async () => {
    publishBuild('1.60.1.9');
    await updateClientTables(context);
    publishBuild('1.60.1.10');
    expect((await updateClientTables(context)).build).toBe('1.60.1.10');
    expect(fs.readdirSync(path.join(context.stateFolder, 'src/wago'))).toEqual(['1.60.1.10']);
  });

  it('keeps the old tables when a new one is missing', async () => {
    publishBuild('1.60.1.9');
    await updateClientTables(context);
    context.pages.set('https://wago.tools/api/builds', JSON.stringify({ wowf: [{ version: '1.60.1.10' }] }));
    expect((await updateClientTables(context)).build).toBe('1.60.1.9');
    expect(context.messages.at(-1)).toContain("The client's tables stay as they were");
  });

  it('reports a first run without a server', async () => {
    await expect(updateClientTables(context)).rejects.toThrow('There are no tables of WoW Forever yet');
    expect(() => findClientTables(context)).toThrow('There are no tables of the game client yet.');
  });
});
