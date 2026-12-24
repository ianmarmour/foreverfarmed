import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { download, downloadClientFile, downloadClientTable } from './download.ts';

const fetchMock = vi.fn<typeof fetch>();

vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

const answer = (status: number, body = ''): void => {
  fetchMock.mockImplementation(() => Promise.resolve(new Response(body, { status })));
};

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('download', () => {
  it('gives the file', async () => {
    answer(200, 'text');

    expect((await download('https://example.com'))?.toString()).toBe('text');
  });

  it.each([403, 404])('gives null without another try after HTTP %i', async (status) => {
    answer(status);

    expect(await download('https://example.com')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives up after three failures', async () => {
    answer(503);

    await expect(download('https://example.com')).rejects.toThrow('HTTP 503');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('downloadClientFile', () => {
  it('throws for a file that does not exist', async () => {
    answer(404);

    await expect(downloadClientFile(7)).rejects.toThrow('the client file 7');
  });
});

describe('downloadClientTable', () => {
  it('gives a table', async () => {
    answer(200, 'Name_lang,ID,Type\nHyjal,616,3\n');

    expect(await downloadClientTable('UiMap', '1.60')).toContain('Hyjal');
  });

  it('refuses a page that is not a table', async () => {
    answer(200, '<html>Try again later</html>');

    await expect(downloadClientTable('UiMap', '1.60')).rejects.toThrow('the table UiMap of build 1.60');
  });
});
