import path from 'node:path';
import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { SCREENS, type Site, launchBrowser, openSite } from './site.ts';
import { VIEWS, reachView } from './views.ts';

const SITE: Site = {
  pages: path.resolve(import.meta.dirname, '../public'),
  data: path.join(import.meta.dirname, 'fixture'),
};

describe.concurrent('every view keeps its text', () => {
  let browser: Browser;
  beforeAll(async () => { browser = await launchBrowser(); });
  afterAll(() => browser.close());

  for (const screen of SCREENS) {
    it.for(VIEWS)(`$name on a ${screen.name}`, async (view, { expect }) => {
      const { page, errors, close } = await openSite(browser, SITE, screen, view.address, view.saved ?? {});
      await reachView(page, view);
      const text = await page.evaluate(() => document.body.innerText);
      const titles = await page.locator('[title]:visible').evaluateAll((elements) => elements.map((element) => element.getAttribute('title')));
      const address = await page.evaluate(() => location.pathname + location.search + location.hash);
      await close();

      expect(errors).toEqual([]);
      const seen = [`Address: ${address}`, text, 'Hover texts:', ...new Set(titles)].join('\n');
      await expect(seen.replace(/[ \t]+$/gm, '')).toMatchFileSnapshot(`golden/${view.name}-${screen.name}.txt`);
    });
  }
});
