import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createQueryClient } from './client.ts';
import { createFileQuery, loadFile } from './load.ts';

const answerWith = (body: string, status = 200) => {
  const fetchFile = vi.fn<typeof fetch>(async () => new Response(body, { status }));
  vi.stubGlobal('fetch', fetchFile);
  return fetchFile;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('loadFile', () => {
  it('asks for a file of the data folder and returns its content', async () => {
    const fetchFile = answerWith('{"size":48}');
    expect(await loadFile('icons.json', z.object({ size: z.number() }))).toEqual({ size: 48 });
    expect(fetchFile).toHaveBeenCalledWith('/data/icons.json');
  });

  it('names a file that is missing', async () => {
    answerWith('not found', 404);
    await expect(loadFile('meta.json', z.object({}))).rejects.toThrow("Couldn't load meta.json (error 404).");
  });

  it('names a file with the wrong content', async () => {
    answerWith('{"size":"big"}');
    await expect(loadFile('icons.json', z.object({ size: z.number() }))).rejects.toThrow("Couldn't read icons.json.");
  });
});

describe('createFileQuery', () => {
  const query = createFileQuery('icons.json', z.object({ size: z.number() }));

  it('downloads a file a single time', async () => {
    const fetchFile = answerWith('{"size":48}');
    const client = createQueryClient();
    const contents = await Promise.all([client.query(query), client.query(query)]);

    expect([...contents, await client.query(query)]).toEqual([{ size: 48 }, { size: 48 }, { size: 48 }]);
    expect(fetchFile).toHaveBeenCalledTimes(1);
  });

  it('tries again when a download fails', async () => {
    vi.useFakeTimers();
    const fetchFile = answerWith('{"size":48}').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const content = createQueryClient().query(query);
    await vi.runAllTimersAsync();

    expect(await content).toEqual({ size: 48 });
    expect(fetchFile).toHaveBeenCalledTimes(2);
  });

  it('gives up on a file that stays missing', async () => {
    vi.useFakeTimers();
    const fetchFile = answerWith('not found', 404);
    const problem = createQueryClient().query(query).catch(String);
    await vi.runAllTimersAsync();

    expect(await problem).toBe("Error: Couldn't load icons.json (error 404).");
    expect(fetchFile).toHaveBeenCalledTimes(3);
  });
});
