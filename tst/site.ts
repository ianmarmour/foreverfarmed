// Opens the site in a browser straight from its files: no server, no network, and a clock that stands still.
import fs from 'node:fs';
import path from 'node:path';
import { type Browser, type BrowserContext, type Page, type Route, chromium } from 'playwright-core';

/** Where a site's files are, and the time it is opened at. */
interface Site {
  /** The folder with `index.html`. */
  readonly pages: string;
  /** The folder served as `/data`. */
  readonly data: string;
}

/** A browser window a site is opened in. */
interface Screen {
  readonly name: 'desktop' | 'phone';
  readonly width: number;
  readonly height: number;
}

/** An open page and the errors it logged. */
interface OpenSite {
  readonly page: Page;
  readonly errors: string[];
  readonly close: () => Promise<void>;
}

const ORIGIN = 'http://site.test';
const SCREENS: readonly Screen[] = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
];
const TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const BLANK_PICTURE = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

/** Uses the browser at BROWSER_CHANNEL, such as `chrome` on a CI machine, or the one Playwright installed. */
const launchBrowser = (): Promise<Browser> => {
  const channel = process.env.BROWSER_CHANNEL;
  return chromium.launch(channel ? { channel } : {});
};

const findFile = (site: Site, pathname: string): string => {
  if (pathname.startsWith('/data/')) return path.join(site.data, pathname.slice('/data/'.length));
  return path.join(site.pages, path.extname(pathname) ? pathname : 'index.html');
};

const answerRequest = async (site: Site, route: Route): Promise<void> => {
  const url = new URL(route.request().url());
  if (url.origin !== ORIGIN) return route.abort();
  const file = findFile(site, decodeURIComponent(url.pathname));
  const extension = path.extname(file);
  if (fs.existsSync(file)) return route.fulfill({ path: file, contentType: TYPES[extension] ?? 'application/octet-stream' });
  if (extension === '.webp') return route.fulfill({ body: BLANK_PICTURE, contentType: 'image/gif' });
  return route.fulfill({ status: 404, body: 'not found' });
};

const prepareContext = async (browser: Browser, site: Site, screen: Screen, saved: Readonly<Record<string, string>>): Promise<BrowserContext> => {
  const context = await browser.newContext({
    viewport: { width: screen.width, height: screen.height },
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
  });
  const { generated } = JSON.parse(fs.readFileSync(path.join(site.data, 'meta.json'), 'utf8'));
  await context.clock.setFixedTime(new Date((generated + 600) * 1000));
  await context.route('**/*', (route) => answerRequest(site, route));
  await context.addInitScript((entries) => {
    for (const [key, value] of entries) if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
  }, Object.entries(saved));
  return context;
};

const openSite = async (browser: Browser, site: Site, screen: Screen, address: string, saved: Readonly<Record<string, string>>): Promise<OpenSite> => {
  const context = await prepareContext(browser, site, screen, saved);
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(ORIGIN + address);
  return { page, errors, close: () => context.close() };
};

export { SCREENS, launchBrowser, openSite };
export type { OpenSite, Screen, Site };
