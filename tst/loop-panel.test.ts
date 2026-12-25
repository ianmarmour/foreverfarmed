// What a player can do on the Herbing tab, and with the panel and the map of a loop.
import path from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type OpenSite, SCREENS, type Site, launchBrowser, openSite } from './site.ts';

const SITE: Site = { pages: path.resolve(import.meta.dirname, '../dist/site'), data: path.join(import.meta.dirname, 'fixture') };
const BETA = { 'ff:beta': '1' };
const LOOP = '/herbing/blasted-lands';

let browser: Browser;
beforeAll(async () => { browser = await launchBrowser(); });
afterAll(() => browser.close());

const open = async (address: string): Promise<OpenSite> => {
  const [desktop] = SCREENS;
  if (!desktop) throw new Error('There is no desktop screen.');
  return openSite(browser, SITE, desktop, address, BETA);
};

/** What part of the map is on show, as its style says it. */
const readView = async (page: Page): Promise<string> => (await page.locator('[style*="--zoom"]').getAttribute('style')) ?? '';
const readZoom = async (page: Page): Promise<number> => Number(/--zoom: ?(?<zoom>[\d.]+)/.exec(await readView(page))?.groups?.zoom);

/** Drags the map from its middle by some pixels. */
const dragMap = async (page: Page, x: number, y: number): Promise<void> => {
  const box = await page.getByAltText('Map of Blasted Lands').locator('xpath=../..').boundingBox();
  if (!box) throw new Error('The map is not on the page.');
  const [middleX, middleY] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(middleX, middleY);
  await page.mouse.down();
  await page.mouse.move(middleX + x, middleY + y, { steps: 4 });
  await page.mouse.up();
};

describe('the Herbing tab', () => {
  it('ranks the zones again after a change of the skill, and remembers it', async () => {
    const { page, close } = await open('/herbing');
    const skills = page.getByRole('row').locator('td:last-child');
    await expect.poll(() => skills.allInnerTexts()).toEqual(['300', '250']);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Herbalism').fill('250');

    await expect.poll(async () => Math.max(...(await skills.allInnerTexts()).map(Number))).toBeLessThanOrEqual(250);
    expect(await page.evaluate(() => localStorage.getItem('ff:herbs'))).toBe('{"skill":250,"speed":11.2,"fall":1,"glove":"0","bounty":0}');
    await close();
  });

  it('finds a zone by one of its herbs', async () => {
    const { page, close } = await open('/herbing');
    await page.getByPlaceholder('Search zones or herbs…').fill('sungrass');
    await page.getByRole('row').filter({ hasText: 'Blasted Lands' }).waitFor();
    await page.getByPlaceholder('Search zones or herbs…').fill('no such herb');

    await expect.poll(() => page.getByText('No zone or herb matches. Try another search.').isVisible()).toBe(true);
    await close();
  });
});

describe('the map of a loop', () => {
  it('plays the lap with the rider in the middle, and starts again', async () => {
    const { page, close } = await open(LOOP);
    await page.getByRole('button', { name: 'Play the lap' }).waitFor();
    const start = await readView(page);
    await page.getByRole('button', { name: 'Play the lap' }).click();
    await expect.poll(() => page.getByLabel('Time in the lap').inputValue().then(Number)).toBeGreaterThan(5);
    await page.getByRole('button', { name: 'Pause' }).click();
    expect(await readView(page)).not.toBe(start);
    await page.getByRole('button', { name: 'Back to the start' }).click();

    expect(await readView(page)).toBe(start);
    expect(await page.getByLabel('Time in the lap').inputValue()).toBe('0');
    await close();
  });

  it('zooms and moves, and never zooms out past the loop', async () => {
    const { page, close } = await open(LOOP);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    const [zoom, zoomedIn] = [await readZoom(page), await readView(page)];
    await dragMap(page, -40, -30);
    expect(await readView(page)).not.toBe(zoomedIn);
    expect(await readZoom(page)).toBe(zoom);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await page.getByRole('button', { name: 'Zoom out' }).click();

    expect(await readZoom(page)).toBeCloseTo(zoom / 2);
    await close();
  });

  it('says so when it fails to load, and keeps the rest of the panel', async () => {
    const { page, close } = await open('/nothing.txt');
    await page.route('**/data/routes/4.json', (route) => route.fulfill({ status: 503, body: 'busy' }));
    await page.goto(`http://site.test${LOOP}`);

    await expect.poll(() => page.getByText("Couldn't load the map. Try again in a minute.").isVisible()).toBe(true);
    expect(await page.getByRole('dialog').getByText('Gromsblood').isVisible()).toBe(true);
    await close();
  });
});

it('opens a herb of a loop, and goes back to the loop', async () => {
  const { page, close } = await open(LOOP);
  await page.getByRole('dialog').getByRole('link', { name: 'Gromsblood' }).click();
  await page.getByRole('heading', { name: 'Gromsblood' }).waitFor();
  expect(new URL(page.url()).pathname).toMatch(/^\/herbing\/item\/\d+$/);
  await page.getByRole('button', { name: 'Blasted Lands' }).click();

  await page.getByRole('heading', { name: 'Blasted Lands' }).waitFor();
  expect(new URL(page.url()).pathname).toBe(LOOP);
  await close();
});
