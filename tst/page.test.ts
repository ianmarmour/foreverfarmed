// What the views in views.ts don't show: how the page reacts to a player and to problems.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type OpenSite, SCREENS, type Site, launchBrowser, openSite } from './site.ts';

const SITE: Site = { pages: path.resolve(import.meta.dirname, '../dist/site'), data: path.join(import.meta.dirname, 'fixture') };
const [DESKTOP] = SCREENS;
const MOST_SCRIPT_BYTES = 250_000;

const findRows = (page: Page) => page.locator('table:not([aria-busy]) tbody tr');
const readFirstRow = (page: Page): Promise<string> => findRows(page).first().innerText();
const readAddress = (page: Page): string => new URL(page.url()).pathname;

/** Answers the first request for a data file with some of its fields changed. */
const answerOnce = (page: Page, file: string, changes: object): Promise<unknown> => {
  const content: object = JSON.parse(fs.readFileSync(path.join(SITE.data, file), 'utf8'));
  return page.route(`**/data/${file}`, (route) => route.fulfill({ json: { ...content, ...changes } }), { times: 1 });
};

/** The choices of the menus on the page that are wider than the menu's own room for them. */
const listCutChoices = (page: Page): Promise<string[]> =>
  page.locator('select').evaluateAll((menus: HTMLSelectElement[]) => menus.flatMap((menu) => {
    const { font, paddingLeft, paddingRight } = getComputedStyle(menu);
    const room = menu.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
    const pen = document.createElement('canvas').getContext('2d');
    if (!pen) throw new Error('This browser has no canvas.');
    pen.font = font;
    return [...menu.options].map(({ text }) => text).filter((text) => pen.measureText(text).width > room);
  }));

let browser: Browser;
beforeAll(async () => { browser = await launchBrowser(); });
afterAll(() => browser.close());

const open = async (address: string): Promise<OpenSite> => {
  if (!DESKTOP) throw new Error('There is no desktop screen.');
  return openSite(browser, SITE, DESKTOP, address, {});
};

it('keeps its scripts small', () => {
  const files = fs.readdirSync(path.join(SITE.pages, 'assets')).filter((name) => name.endsWith('.js'));
  const bytes = files.map((name) => gzipSync(fs.readFileSync(path.join(SITE.pages, 'assets', name))).length);

  expect(bytes.reduce((total, size) => total + size, 0)).toBeLessThan(MOST_SCRIPT_BYTES);
});

describe('the page', () => {
  it('ranks the mobs again after a change of a setting, and remembers it', async () => {
    const { page, close } = await open('/grinding');
    const before = await readFirstRow(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Character DPS').fill('900');
    await expect.poll(() => readFirstRow(page)).not.toBe(before);
    const after = await readFirstRow(page);
    await page.reload();

    expect(await readFirstRow(page)).toBe(after);
    await close();
  });

  it('follows an old link on the open page', async () => {
    const { page, close } = await open('/grinding');
    await findRows(page).first().waitFor();
    await page.evaluate(() => { location.hash = '#us-110-mob-7441'; });
    await expect.poll(() => page.url()).toMatch(/\/grinding\/mob\/7441$/);
    await findRows(page).first().waitFor();

    expect(await page.getByRole('button', { name: 'US', exact: true }).getAttribute('aria-pressed')).toBe('true');
    await close();
  });
});

describe('loading', () => {
  it('tries again when a file fails to load', async () => {
    const { page, close } = await open('/nothing.txt');
    await page.route('**/data/loot/mobs.json', (route) => route.fulfill({ status: 503, body: 'busy' }), { times: 1 });
    await page.goto('http://site.test/grinding');

    await findRows(page).first().waitFor();
    expect(await page.getByRole('alert').count()).toBe(0);
    await close();
  });

  it('keeps the old prices on the page until the new ones are here', async () => {
    const { page, close } = await open('/grinding');
    const before = await readFirstRow(page);
    const { promise, resolve } = Promise.withResolvers<void>();
    await page.route('**/data/h/*.json', async (route) => { await promise; await route.fallback(); });
    await page.getByRole('button', { name: 'US', exact: true }).click();
    await page.getByRole('button', { name: 'US', exact: true, pressed: true }).waitFor();

    expect(await readFirstRow(page)).toBe(before);
    resolve();
    await expect.poll(() => readFirstRow(page)).not.toBe(before);
    await close();
  });

  it('names a file that is missing, and keeps the rest of the page', async () => {
    const { page, close } = await open('/nothing.txt');
    await page.route('**/data/loot/mobs.json', (route) => route.fulfill({ status: 503, body: 'busy' }));
    await page.goto('http://site.test/grinding');

    await page.getByText("Couldn't load loot/mobs.json (error 503).").waitFor();
    expect(await page.getByText('Auction Data').isVisible()).toBe(true);
    expect(await page.getByRole('button', { name: 'Horde' }).or(page.getByRole('button', { name: 'Alliance' })).first().isVisible()).toBe(true);
    await close();
  });
});

describe('a page that was opened before the site got new data', () => {
  it('loads everything again for another auction house', async () => {
    const [fresh, old] = await Promise.all([open('/grinding'), open('/nothing.txt')]);
    await answerOnce(old.page, 'meta.json', { generated: 1 });
    await answerOnce(old.page, 'loot/version.json', { hash: 'an hour ago' });
    await old.page.goto('http://site.test/grinding');
    await Promise.all([fresh, old].map(({ page }) => findRows(page).first().waitFor()));
    const before = await Promise.all([fresh, old].map(({ page }) => readFirstRow(page)));
    await Promise.all([fresh, old].map(({ page }) => page.getByRole('button', { name: 'US', exact: true }).click()));
    await expect.poll(() => readFirstRow(fresh.page)).not.toBe(before[0]);

    await expect.poll(() => readFirstRow(old.page)).toBe(await readFirstRow(fresh.page));
    expect(before[1]).not.toBe(before[0]);
    await Promise.all([fresh.close(), old.close()]);
  });
});

describe('the menus', () => {
  it.each(['/grinding', '/dungeons?beta=1', '/herbing?beta=1', '/mining?beta=1'])('have room for every choice on %s', async (address) => {
    const { page, close } = await open(address);
    await findRows(page).first().waitFor();
    await page.getByRole('button', { name: 'Settings' }).click();

    expect(await listCutChoices(page)).toEqual([]);
    await close();
  });
});

describe('a panel', () => {
  it('opens a mob, one of its items, and goes back to where it was', async () => {
    const { page, close } = await open('/');
    await findRows(page).first().click();
    const loot = page.getByRole('dialog').getByRole('link').filter({ has: page.locator('b') });
    const address = readAddress(page);
    await loot.last().click();
    await expect.poll(() => readAddress(page)).toMatch(/^\/grinding\/item\/\d+$/);
    await page.getByRole('button', { name: 'Back to Winterfall Totemic' }).click();

    await expect.poll(() => readAddress(page)).toBe(address);
    await expect.poll(() => loot.last().evaluate((link) => link.getBoundingClientRect().top < innerHeight)).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => readAddress(page)).toBe('/grinding');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await close();
  });

  it('filters a loot table', async () => {
    const { page, close } = await open('/grinding/mob/7441');
    const panel = page.getByRole('dialog');
    await panel.getByPlaceholder('Filter items…').fill('recipe zzz');

    await expect.poll(() => panel.getByText('No item matches.').isVisible()).toBe(true);
    await close();
  });

  it('opens a mob without its loot table when that is missing', async () => {
    const { page, close } = await open('/nothing.txt');
    await page.route('**/data/loot/pool/*.json', (route) => route.fulfill({ status: 503, body: 'busy' }));
    await page.goto('http://site.test/grinding/mob/7441');

    await page.getByText("Couldn't load the loot table. Try again in a minute.").waitFor();
    expect(await page.getByRole('dialog').getByText('gold per hour').isVisible()).toBe(true);
    await close();
  });
});
