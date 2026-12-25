import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createDeployments } from './deployments.ts';

const fetchMock = vi.fn<typeof fetch>();
const deployments = createDeployments({ accountId: 'account', token: 'secret', worker: 'site' });
const ADDRESS = 'https://api.cloudflare.com/client/v4/accounts/account/workers/scripts/site/deployments';

const answer = (body: unknown, status = 200): void => {
  fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
};

beforeEach(() => { vi.stubGlobal('fetch', fetchMock); });
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

it('finds the versions of the newest deployment', async () => {
  const list = [{ id: 'b', versions: [{ version_id: 'new', percentage: 100 }] }, { id: 'a', versions: [{ version_id: 'old', percentage: 100 }] }];
  answer({ success: true, result: { deployments: list } });

  expect(await deployments.findLive()).toEqual([{ versionId: 'new', percentage: 100 }]);
  expect(fetchMock.mock.lastCall?.[0]).toBe(ADDRESS);
});

it('finds none before the first deployment', async () => {
  answer({ success: true, result: { deployments: [] } });

  expect(await deployments.findLive()).toBeNull();
});

it('finds none when there is no Worker yet', async () => {
  answer({ errors: [{ message: 'no such worker' }] }, 404);

  expect(await deployments.findLive()).toBeNull();
});

it('gives visitors a version again', async () => {
  answer({ success: true, result: {} });
  await deployments.restore([{ versionId: 'old', percentage: 100 }]);

  expect(fetchMock.mock.lastCall?.[1]).toMatchObject({
    method: 'POST',
    body: '{"strategy":"percentage","versions":[{"version_id":"old","percentage":100}]}',
  });
});

it('says what Cloudflare refused', async () => {
  answer({ errors: [{ message: 'not allowed' }] }, 403);

  await expect(deployments.findLive()).rejects.toThrow('HTTP 403: {"errors":[{"message":"not allowed"}]}');
  await expect(deployments.restore([])).rejects.toThrow('HTTP 403');
});
