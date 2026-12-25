// What a player can do with a dungeon's panel and the map in it.
import path from 'node:path';
import type { Browser, Locator, Page } from 'playwright-core';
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
const findMap = (page: Page): Locator => page.getByLabel(/^Map of the run/);
const findPulls = (page: Page): Locator => page.locator('[data-pull]');
const moveSlider = (page: Page, value: string): Promise<void> => page.getByLabel('Time in the run').fill(value);
const pointAtMiddle = async (map: Locator): Promise<void> => {
  const box = await map.boundingBox();
  if (!box) throw new Error('The map is not on the page.');
  await map.page().mouse.move(box.x + box.width / 2, box.y + box.height / 2);
};

describe('the map of a dungeon', () => {
  it('goes to the pull that is clicked in the list', async () => {
    const { page, close } = await open('/dungeons/the-stockade');
    await findPulls(page).nth(1).click();
    await pointAtMiddle(findMap(page));

    await page.getByText('Pull 2', { exact: true }).waitFor();
    expect(await findPulls(page).nth(1).getAttribute('class')).toContain('pointed');
    await close();
  });

  it('plays the run, and stops when told to', async () => {
    const { page, close } = await open('/dungeons/the-stockade');
    await page.getByRole('button', { name: 'Play the run' }).click();
    await expect.poll(() => page.getByLabel('Time in the run').inputValue().then(Number)).toBeGreaterThan(5);
    await page.getByRole('button', { name: 'Pause' }).click();
    const stopped = await page.getByLabel('Time in the run').inputValue();
    await page.waitForTimeout(200);

    expect(await page.getByLabel('Time in the run').inputValue()).toBe(stopped);
    await close();
  });

  it('marks what is over in the list, and starts again', async () => {
    const { page, close } = await open('/dungeons/the-stockade');
    const done = page.locator('[data-pull][class*="done"]');
    await moveSlider(page, '1000');
    expect(await done.count()).toBe(await findPulls(page).count());
    await page.getByRole('button', { name: 'Back to the start' }).click();

    expect(await done.count()).toBe(0);
    await close();
  });

  it('says why there is no 3D view when it fails to load', async () => {
    const { page, close } = await open('/nothing.txt');
    await page.route('**/*.floors.json', (route) => route.fulfill({ status: 503, body: 'busy' }));
    await page.goto('http://site.test/dungeons/the-stockade');
    await page.getByRole('button', { name: '3D' }).click();

    await page.getByTitle('The 3D view needs WebGL').waitFor({ state: 'attached' });
    expect(await page.getByRole('button', { name: 'Map', exact: true }).getAttribute('aria-pressed')).toBe('true');
    await close();
  });
});

describe('the panel of a dungeon', () => {
  it('opens a boss, and goes back to the dungeon', async () => {
    const { page, close } = await open('/dungeons');
    await page.getByRole('row', { name: 'The Stockade' }).click();
    await page.getByRole('dialog').getByRole('link', { name: 'Bazil Thredd' }).click();
    await page.getByRole('button', { name: 'Back to The Stockade' }).click();

    await expect.poll(() => new URL(page.url()).pathname).toBe('/dungeons/the-stockade');
    await findMap(page).waitFor();
    await close();
  });

  it('switches to a full clear, which has no way to play', async () => {
    const { page, close } = await open('/dungeons/the-stockade');
    await findMap(page).waitFor();
    await page.getByRole('button', { name: 'Full Clear' }).click();

    await page.getByRole('button', { name: 'Play the run' }).waitFor({ state: 'detached' });
    expect(await findMap(page).isVisible()).toBe(true);
    await close();
  });
});
