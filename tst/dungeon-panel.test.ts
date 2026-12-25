// What a player can do with a dungeon's panel.
import path from 'node:path';
import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type OpenSite, SCREENS, type Site, launchBrowser, openSite } from './site.ts';

const SITE: Site = { pages: path.resolve(import.meta.dirname, '../dist/site'), data: path.join(import.meta.dirname, 'fixture') };
const BETA = { 'ff:beta': '1' };

let browser: Browser;
beforeAll(async () => { browser = await launchBrowser(); });
afterAll(() => browser.close());

const open = async (address: string): Promise<OpenSite> => {
  const [desktop] = SCREENS;
  if (!desktop) throw new Error('There is no desktop screen.');
  return openSite(browser, SITE, desktop, address, BETA);
};

describe('the panel of a dungeon', () => {
  it('opens a boss, and goes back to the dungeon', async () => {
    const { page, close } = await open('/dungeons');
    await page.getByRole('row', { name: 'The Stockade' }).click();
    await page.getByRole('dialog').getByRole('link', { name: 'Bazil Thredd' }).click();
    await page.getByRole('button', { name: 'Back to The Stockade' }).click();

    await expect.poll(() => new URL(page.url()).pathname).toBe('/dungeons/the-stockade');
    await page.getByRole('dialog').getByRole('heading', { name: 'The Stockade' }).waitFor();
    await close();
  });
});
