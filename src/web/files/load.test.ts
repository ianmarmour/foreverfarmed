import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { loadFile, loadOnce } from './load.ts';

const answerWith = (body: string, status = 200) => {
  const fetchFile = vi.fn<typeof fetch>(async () => new Response(body, { status }));
  vi.stubGlobal('fetch', fetchFile);
  return fetchFile;
};

afterEach(() => vi.unstubAllGlobals());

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

describe('loadOnce', () => {
  it('loads each key a single time', async () => {
    const load = vi.fn<(key: string) => Promise<string>>(async (key) => `content of ${key}`);
    const loadRemembered = loadOnce(load);
    expect(loadRemembered('one')).toBe(loadRemembered('one'));
    expect(await loadRemembered('two')).toBe('content of two');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
