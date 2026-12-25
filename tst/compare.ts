// Compares every view of two builds of the site on the same data, by text and by pixel:
//   node tst/compare.ts <folder of the page before> <folder of the page after> [data folder] [folder for differing pictures] [views]
// where [views] is a regular expression for the names of the views to compare.
import fs from 'node:fs';
import path from 'node:path';
import type { Browser } from 'playwright-core';
import sharp from 'sharp';
import { SCREENS, type Screen, type Site, launchBrowser, openSite } from './site.ts';
import { VIEWS, type View, reachView } from './views.ts';

/** What one build shows in one view. */
interface Look {
  readonly text: string;
  readonly picture: Buffer;
  readonly errors: readonly string[];
}

const MOST_PIXELS_CHANGED = 0.001;
const CHANNELS = 3;
const SAME_SHADE = 8;
const WORKERS = 3;

const [before, after, data = 'public/data', pictures = 'coverage/compare', names = ''] = process.argv.slice(2);
if (!before || !after) throw new Error('Usage: node tst/compare.ts <before> <after> [data] [pictures] [views]');

const captureView = async (browser: Browser, site: Site, screen: Screen, view: View): Promise<Look> => {
  const { page, errors, close } = await openSite(browser, site, screen, view.address, view.saved ?? {});
  await reachView(page, view);
  const text = await page.evaluate(() => document.body.innerText);
  const picture = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
  await close();
  return { text, picture, errors };
};

const readPixels = (picture: Buffer) => sharp(picture).removeAlpha().raw().toBuffer({ resolveWithObject: true });

/** The share of pixels that differ, or 1 when the pictures differ in size. */
const measureChange = async (first: Buffer, second: Buffer): Promise<number> => {
  const [one, two] = await Promise.all([readPixels(first), readPixels(second)]);
  if (one.info.width !== two.info.width || one.info.height !== two.info.height) return 1;
  if (one.data.equals(two.data)) return 0;
  const isOff = (index: number): boolean => Math.abs((one.data[index] ?? 0) - (two.data[index] ?? 0)) > SAME_SHADE;
  let changed = 0;
  for (let index = 0; index < one.data.length; index += CHANNELS) {
    if (isOff(index) || isOff(index + 1) || isOff(index + 2)) changed += 1;
  }
  return changed / (one.info.width * one.info.height);
};

const compareView = async (browser: Browser, screen: Screen, view: View): Promise<string | null> => {
  const name = `${view.name}-${screen.name}`;
  const [old, current] = await Promise.all([before, after].map((pages) => captureView(browser, { pages: path.resolve(pages), data: path.resolve(data) }, screen, view)));
  if (!old || !current) throw new Error(`${name} was not captured.`);
  const change = await measureChange(old.picture, current.picture);
  const problems = [
    ...(old.text === current.text ? [] : ['its text differs']),
    ...(change <= MOST_PIXELS_CHANGED ? [] : [`${(change * 100).toFixed(2)}% of its pixels differ`]),
    ...current.errors.map((error) => `it logs "${error}"`),
  ];
  if (problems.length === 0) return null;
  fs.mkdirSync(pictures, { recursive: true });
  for (const [when, look] of Object.entries({ before: old, after: current })) {
    fs.writeFileSync(path.join(pictures, `${name}-${when}.png`), look.picture);
    fs.writeFileSync(path.join(pictures, `${name}-${when}.txt`), look.text);
  }
  return `${name}: ${problems.join(', ')}`;
};

const compareAll = async (browser: Browser): Promise<string[]> => {
  const waiting = SCREENS.flatMap((screen) => VIEWS.filter(({ name }) => new RegExp(names).test(name)).map((view) => ({ screen, view })));
  const total = waiting.length;
  const problems: string[] = [];
  const work = async (): Promise<void> => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const problem = await compareView(browser, next.screen, next.view);
      if (problem) problems.push(problem);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, work));
  console.log(`${total - problems.length} of ${total} views look the same.`);
  return problems;
};

const browser = await launchBrowser();
const problems = await compareAll(browser);
await browser.close();
if (problems.length > 0) throw new Error(problems.join('\n'));
