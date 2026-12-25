// Checks that the site serves what was deployed.
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { type RetryLimits, retry } from '../pipeline/requests/retry.ts';

const META = 'data/meta.json';
/** No more than every version of the file has, because the version before is checked too. */
const metaSchema = z.object({ houses: z.array(z.unknown()).min(1) });
/** A new version reaches every visitor within seconds. This waits for up to a minute. */
const PATIENCE: RetryLimits = { attempts: 6, delay: 4000 };

const readPage = async (address: string): Promise<Buffer> => {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address} answered HTTP ${response.status}.`);
  return Buffer.from(await response.arrayBuffer());
};

/** Checks that the page can show prices, and throws what is wrong with them otherwise. */
const checkPrices = async (site: string): Promise<void> => {
  metaSchema.parse(JSON.parse((await readPage(`${site}/${META}`)).toString()));
};

const checkFile = async (site: string, folder: string, file: string): Promise<void> => {
  const address = `${site}/${file === 'index.html' ? '' : file}`;
  const [served, deployed] = await Promise.all([readPage(address), fs.readFile(path.join(folder, file))]);
  if (!served.equals(deployed)) throw new Error(`${address} isn't the file that was deployed.`);
};

/** The scripts of the page. Each build gives them another name, so the page always asks for its own. */
const listScripts = async (folder: string): Promise<string[]> => {
  const page = await fs.readFile(path.join(folder, 'index.html'), 'utf8');
  const scripts = [...page.matchAll(/<script[^>]* src="\/?(?<file>[^"]+)"/g)].flatMap(({ groups }) => groups?.file ?? []);
  if (scripts.length === 0) throw new Error(`The page in ${folder} has no script.`);
  return scripts;
};

/** Waits until the site serves the page, the scripts, and the prices in a folder, and throws what is wrong if it doesn't. */
const checkDeployment = async (site: string, folder: string, patience = PATIENCE): Promise<void> => {
  const files = ['index.html', META, ...await listScripts(folder)];
  await retry(async () => {
    for (const file of files) await checkFile(site, folder, file);
    await checkPrices(site);
  }, patience);
};

export { checkDeployment, checkPrices };
