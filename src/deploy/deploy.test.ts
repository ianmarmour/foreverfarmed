import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deploySite } from './deploy.ts';
import type { VersionShare } from './deployments.ts';

const OLD: readonly VersionShare[] = [{ versionId: 'old', percentage: 100 }];

const createPage = (script: string): string => `<!DOCTYPE html><script type="module" crossorigin src="/assets/${script}"></script>`;
const createMeta = (generated: number): string => JSON.stringify({ generated, houses: [{ key: 'us-1' }] });
const createFiles = (name: string, generated: number): Record<string, string> =>
  ({ 'index.html': createPage(`${name}.js`), [`assets/${name}.js`]: `run('${name}')`, 'data/meta.json': createMeta(generated) });

/** What the site serves. A file that is missing gives the page, as on Cloudflare. */
let served: Readonly<Record<string, string>> = {};
let folder = '';
const restore = vi.fn<(versions: readonly VersionShare[]) => Promise<void>>(() => Promise.resolve());

beforeEach(() => {
  served = createFiles('old', 1);
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-'));
  for (const [file, text] of Object.entries(createFiles('new', 2))) {
    fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    fs.writeFileSync(path.join(folder, file), text);
  }
  vi.stubGlobal('fetch', (address: string) => Promise.resolve(new Response(served[new URL(address).pathname.slice(1)] ?? served['index.html'] ?? '')));
});
afterEach(() => {
  vi.unstubAllGlobals();
  restore.mockClear();
  fs.rmSync(folder, { recursive: true, force: true });
});

/** Deploys the folder, after which the site serves `next`. */
const deploy = (next: Readonly<Record<string, string>>, live: readonly VersionShare[] | null = OLD): Promise<void> =>
  deploySite({
    folder,
    site: 'https://site.test',
    deployments: { findLive: () => Promise.resolve(live), restore },
    upload: () => { served = next; return Promise.resolve(); },
    log: () => undefined,
    patience: { attempts: 2, delay: 0 },
  });

describe('deploySite', () => {
  it('leaves a version that works', async () => {
    await deploy(createFiles('new', 2));

    expect(restore).not.toHaveBeenCalled();
  });

  it.each([
    ['the old page is still there', createFiles('old', 1), "https://site.test/ isn't the file that was deployed"],
    ['the script is missing', { ...createFiles('new', 2), 'assets/new.js': createPage('new.js') }, "assets/new.js isn't the file"],
    ['the prices are old', { ...createFiles('new', 2), 'data/meta.json': createMeta(1) }, "data/meta.json isn't the file"],
  ])('goes back when %s', async (_, next, problem) => {
    await expect(deploy(next)).rejects.toThrow(problem);
    expect(restore).toHaveBeenCalledWith(OLD);
  });

  it.each([['cut off', '{"houses":', 'JSON'], ['empty', '{"houses":[]}', 'houses']])('goes back when the prices were %s before they were sent', async (_, meta, problem) => {
    fs.writeFileSync(path.join(folder, 'data/meta.json'), meta);

    await expect(deploy({ ...createFiles('new', 2), 'data/meta.json': meta })).rejects.toThrow(problem);
    expect(restore).toHaveBeenCalledWith(OLD);
  });

  it.each([
    ['there was no version before', null, createFiles('old', 1)],
    ["the site didn't work before either", OLD, {}],
  ])('stays when %s', async (_, live, before) => {
    served = before;

    await expect(deploy({}, live)).rejects.toThrow('there is none to go back to');
    expect(restore).not.toHaveBeenCalled();
  });
});
