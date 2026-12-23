// One-off lookups on Wowhead's WoW Forever database, run by hand (never by the hourly job), to fill a gap no other
// source covers: what a crate or satchel contains, or a mob's drops where the recorders have too few kills. One page,
// one table, saved to source/lookups/<type>-<id>.<tab>.json with where and when it came from, for the pipeline to read.
//
//   npm run lookup -- item 272151            an item's "Contains" table (a crate, a satchel)
//   npm run lookup -- npc 249225             an NPC's "Drops" table
//   npm run lookup -- object 179564 contains a chest's contents
//   npm run lookup -- item 272151 --from page.html   the same, from a page you saved in your browser (File, Save Page As)
//
// It opens the page in a plain headless browser (Playwright, which must be installed where it runs), or reads a page
// you saved, and reads the table the page itself carries. If Wowhead turns the headless browser away, it says so and
// saves nothing: it doesn't try to get round that (save the page from your own browser instead).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Lookup } from '../shared/types.d.ts';
import { ROOT, logger } from './lib/util.ts';

const log = logger('lookup');
const TYPES = { item: 'contains', npc: 'drops', object: 'contains' } as const;
type Type = keyof typeof TYPES;

/** The table a Wowhead page carries for one of its tabs: Listview({ id: '<tab>', ..., _totalCount: n, data: [...] }). */
export function readTable(html: string, tab: string): { total: number; rows: Lookup['rows'] } | null {
  const at = html.search(new RegExp(`id:\\s*'${tab}'`));
  if (at < 0) return null;
  const block = html.slice(at, at + 400_000);
  const total = Number(/_totalCount:\s*(\d+)/.exec(block)?.[1] ?? 0);
  const start = block.search(/\bdata:\s*\[/);
  if (start < 0) return null;
  // The data array: from its "[" to the matching "]" (strings may hold brackets).
  const open = block.indexOf('[', start);
  let depth = 0, end = -1, quote = '';
  for (let i = open; i < block.length; i++) {
    const c = block[i]!;
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '[') depth++;
    else if (c === ']' && --depth === 0) { end = i; break; }
  }
  if (end < 0) return null;
  const data = JSON.parse(block.slice(open, end + 1)) as { id: number; name?: string; count?: number; outof?: number; stack?: [number, number]; pctstack?: string }[];
  return {
    total,
    rows: data.map((x) => ({
      id: x.id, name: x.name ?? '', count: x.count ?? 0, outof: x.outof ?? total,
      ...(x.stack ? { stack: x.stack } : {}),
      // "{2: 22.1, 3: 29.8}": the share of drops with each stack size
      ...(x.pctstack ? { stacks: Object.fromEntries([...x.pctstack.matchAll(/(\d+):\s*([\d.]+)/g)].map((m) => [m[1]!, +m[2]!])) } : {}),
    })),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const fromAt = args.indexOf('--from'), from = fromAt >= 0 ? args[fromAt + 1] : undefined;
  if (fromAt >= 0) args.splice(fromAt, 2);
  const [type, idText, tabArg] = args;
  const id = Number(idText);
  if (!type || !(type in TYPES) || !Number.isInteger(id) || id <= 0) {
    console.error('usage: npm run lookup -- <item|npc|object> <id> [tab: contains, drops, ...] [--from saved-page.html]');
    process.exit(2);
  }
  const tab = tabArg ?? TYPES[type as Type];
  const url = `https://www.wowhead.com/forever/${type}=${id}`;
  // The page: one saved from a browser (File, Save Page As), or loaded here in a plain headless browser.
  let html: string, how: string;
  if (from) {
    html = fs.readFileSync(from, 'utf8');
    how = `saved page ${from}`;
  } else {
    let chromium: { launch(): Promise<{ newPage(): Promise<{ goto(u: string, o: object): Promise<{ status(): number } | null>; waitForTimeout(ms: number): Promise<void>; content(): Promise<string> }>; close(): Promise<void> }> };
    try {
      // Not a dependency of the site: only this tool, run by hand, needs it (a global install is found too).
      ({ chromium } = createRequire(import.meta.url)('playwright') as { chromium: typeof chromium });
    } catch {
      console.error('Playwright is needed to load the page here: install it (npm i -g playwright), or save the page from your browser and pass it with --from.');
      process.exit(1);
    }
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForTimeout(3000);
      html = await page.content();
      how = `HTTP ${res?.status() ?? 0}`;
    } finally {
      await browser.close();
    }
  }
  const table = readTable(html, tab);
  if (!table) {
    console.error(`${url}: no "${tab}" table (${how}). Wowhead may have turned the request away (save the page from your browser and pass it with --from), or the page has no such tab: nothing saved.`);
    process.exitCode = 1;
  } else {
    const out: Lookup = { url, tab, fetched: new Date().toISOString(), total: table.total, rows: table.rows };
    const file = path.join(ROOT, 'source', 'lookups', `${type}-${id}.${tab}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
    log(`${url} ${tab}: ${table.rows.length} entries from ${table.total} (${how}) -> ${path.relative(ROOT, file)}`);
  }
}
