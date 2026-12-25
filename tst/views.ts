// The views of the site that must keep their text and look, each reached the way a player would.
import type { Page } from 'playwright-core';

/** One view: an address, what the browser remembers, and the steps to reach it. */
interface View {
  readonly name: string;
  readonly address: string;
  readonly saved?: Readonly<Record<string, string>>;
  readonly reach?: (page: Page) => Promise<unknown>;
}

const BETA = { 'ff:beta': '1' };
const TABLE_ROW = 'table:not([aria-busy]):visible tbody tr:not(.sk)';

const waitForRows = (page: Page) => page.locator(TABLE_ROW).first().waitFor();
const waitForPanel = (page: Page) => page.getByRole('button', { name: 'Close' }).waitFor();
const openSettings = (page: Page) => page.getByRole('button', { name: 'Settings' }).click();
/** Opens the first mob, and waits for its loot table and the map that comes with it. */
const openFirstMob = async (page: Page) => {
  await waitForRows(page);
  await page.locator(TABLE_ROW).first().click();
  await page.getByText('Raw Gold').waitFor();
  await page.waitForLoadState('networkidle');
};

const VIEWS: readonly View[] = [
  { name: 'grinding', address: '/' },
  { name: 'grinding-beta', address: '/?beta=1' },
  { name: 'grinding-beta-off', address: '/?beta=0', saved: BETA },
  { name: 'grinding-filters', address: '/grinding', reach: (page) => page.getByRole('button', { name: 'Filter' }).click() },
  { name: 'grinding-settings', address: '/grinding', reach: openSettings },
  { name: 'grinding-search', address: '/grinding', reach: (page) => page.getByPlaceholder('Search mobs').fill('winter') },
  { name: 'grinding-by-name', address: '/grinding', reach: (page) => page.locator('th:visible', { hasText: 'Mob' }).first().click() },
  { name: 'grinding-saved', address: '/', saved: { 'loot-ledger': '{"h":"us-110","d":700,"hl":9000,"tr":7,"ly":0,"mf":["world","elite","rare","confHigh","confMed","confLow"]}' } },
  { name: 'grinding-german', address: '/', saved: { 'loot-ledger': '{"lang":"de"}' } },
  { name: 'mob', address: '/grinding', reach: openFirstMob },
  { name: 'mob-by-chance', address: '/grinding', reach: async (page) => { await openFirstMob(page); await page.getByRole('button', { name: 'By Chance' }).click(); } },
  { name: 'mob-old-link', address: '/#us-110-mob-7441', reach: waitForPanel },
  { name: 'item', address: '/item/12803' },
  { name: 'dungeons', address: '/dungeons', saved: BETA },
  { name: 'dungeons-full-clear', address: '/dungeons', saved: { ...BETA, 'loot-ledger': '{"du":"full","dr":"1","dg":"ho","gd":2000}' } },
  { name: 'dungeon', address: '/dungeons/the-stockade', saved: BETA, reach: waitForPanel },
  { name: 'herbing', address: '/herbing', saved: BETA },
  { name: 'herbing-route', address: '/herbing/blasted-lands', saved: BETA, reach: waitForPanel },
  { name: 'herbing-settings', address: '/herbing', saved: { ...BETA, 'ff:herbs': '{"skill":250,"speed":14,"fall":2}' }, reach: openSettings },
  { name: 'mining-route', address: '/mining/burning-steppes', saved: BETA, reach: waitForPanel },
];

/** Goes to a view and waits until nothing on it changes any more. */
const reachView = async (page: Page, view: View): Promise<void> => {
  await waitForRows(page);
  await view.reach?.(page);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(300);
};

export { VIEWS, reachView };
export type { View };
