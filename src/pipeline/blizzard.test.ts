import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { fetchBlizzard, fetchToken, localizedNameSchema } from './blizzard.ts';

const request = { region: 'us', path: '/data/wow/item/1', namespace: 'static-forever-us' };
const schema = z.object({ id: z.number() });
const fetchMock = vi.fn<typeof fetch>();

vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('fetchToken', () => {
  it('signs in with the credentials of the environment', async () => {
    vi.stubEnv('BLIZZARD_CLIENT_ID', 'name');
    vi.stubEnv('BLIZZARD_CLIENT_SECRET', 'word');
    fetchMock.mockResolvedValue(Response.json({ access_token: 'token' }));

    expect(await fetchToken()).toBe('token');
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({ Authorization: `Basic ${btoa('name:word')}` });
  });

  it('throws when Blizzard refuses', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

    await expect(fetchToken()).rejects.toThrow('HTTP 401');
  });
});

describe('fetchBlizzard', () => {
  it('gives the body and when it was published', async () => {
    fetchMock.mockResolvedValue(Response.json({ id: 1 }, { headers: { 'last-modified': 'Thu, 24 Dec 2026 20:00:00 GMT' } }));

    expect(await fetchBlizzard('token', { ...request, locale: 'en_US' }, schema)).toEqual({ body: { id: 1 }, modifiedAt: Date.UTC(2026, 11, 24, 20) });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://us.api.blizzard.com/data/wow/item/1?namespace=static-forever-us&locale=en_US');
  });

  it('gives null for something that does not exist', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

    expect(await fetchBlizzard('token', request, schema)).toBeNull();
  });

  it('takes the names of the page\'s languages', async () => {
    fetchMock.mockResolvedValue(Response.json({ en_US: 'Wolf', de_DE: 'Wolf', it_IT: 'Lupo' }));

    expect((await fetchBlizzard('token', request, localizedNameSchema))?.body).toEqual({ en_US: 'Wolf', de_DE: 'Wolf' });
  });

  it('tries three times', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 })).mockResolvedValueOnce(new Response(null, { status: 503 }));
    fetchMock.mockResolvedValueOnce(Response.json({ id: 1 }));

    expect((await fetchBlizzard('token', request, schema))?.body).toEqual({ id: 1 });

    fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 500 })));
    await expect(fetchBlizzard('token', request, schema)).rejects.toThrow('HTTP 500');
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});
