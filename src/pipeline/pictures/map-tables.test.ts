import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readMapTables } from './map-tables.ts';

const TABLES: Readonly<Record<string, string>> = {
  UiMap: 'Name_lang,ID,System,Type\nFelwood,1448,0,3\n',
  UiMapAssignment: 'ID,UiMapID,AreaID\n1,1448,361\n',
  UiMapXMapArt: 'ID,PhaseID,UiMapArtID,UiMapID\n1,0,9,1448\n',
  UiMapArtTile: 'ID,RowIndex,ColIndex,LayerIndex,FileDataID,UiMapArtID\n1,0,0,0,100,9\n',
  WorldMapOverlay: 'ID,UiMapArtID,TextureWidth,TextureHeight,OffsetX,OffsetY\n5,9,300,200,30,40\n',
  WorldMapOverlayTile: 'ID,RowIndex,ColIndex,LayerIndex,FileDataID,WorldMapOverlayID\n1,0,0,0,200,5\n',
};
const fetchMock = vi.fn<(url: string) => Promise<Response>>();
const log = vi.fn<(message: string) => void>();
const context = { dataFolder: '', stateFolder: '', log };

const answerWithTables = (): void => {
  fetchMock.mockImplementation((url) => Promise.resolve(new Response(TABLES[new URL(url).pathname.split('/')[2] ?? ''])));
};

beforeEach(() => {
  context.stateFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-'));
  vi.stubGlobal('fetch', fetchMock);
  answerWithTables();
});
afterEach(() => {
  fs.rmSync(context.stateFolder, { recursive: true });
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('readMapTables', () => {
  it('downloads the tables once for each build', async () => {
    expect((await readMapTables('1.60.1', context)).maps).toEqual([{ ID: 1448, Name_lang: 'Felwood', Type: 3, System: 0 }]);
    await readMapTables('1.60.1', context);
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://wago.tools/db2/UiMap/csv?build=1.60.1');

    await readMapTables('1.60.2', context);
    expect(fetchMock).toHaveBeenCalledTimes(12);
  });

  it('keeps the tables of the last build when the new ones are not there yet', async () => {
    await readMapTables('1.60.1', context);
    fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 404 })));

    expect((await readMapTables('1.60.2', context)).overlays).toHaveLength(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('The map tables stay as they were'));
  });
});
