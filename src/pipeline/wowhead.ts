// Drops recorded on Wowhead's WoW Forever database, for the mobs our own sources have too few kills of (3,800 so far),
// for what a crate or satchel holds, and for the herb nodes only Forever has (what they give, and where). The pages are
// read by hand, never by the hourly job, with the wowhead tool in ianmarmour/loot-ledger; this files its reports in
// source/wowhead.json, one line a mob, which the loot and dungeon steps read:
//
//   wowhead monster -wowhead-only npc:249225 npc:249226 > report.json
//   wowhead contents item:272151 > crate.json
//   npm run wowhead -- report.json crate.json   (or a folder of reports: npm can't pass on thousands of names)
import fs from 'node:fs';
import path from 'node:path';
import type { WowheadFile, WowheadTable } from '../shared/types.d.ts';
import { PINNED_MAPS } from './dungeons/pinned-places.ts';
import { ROOT, logger, readJson } from './lib/util.ts';

const log = logger('wowhead');
const FILE = path.join(ROOT, 'source', 'wowhead.json');
const PLACED = new Set(PINNED_MAPS.map(({ title }) => title)); // dungeons whose mobs' pins are kept
/** The part of the tool's report read here. */
interface Report {
  kind: string;
  id: number;
  wowhead: {
    fetchedAt: string; name: string; facts: string[]; maps: { name: string; coords: [number, number][] }[];
    tables: { kind: string; total: number; rows: { id: number; drops: number | null; outOf: number | null; displayedPct: string; stack?: string }[] }[];
  };
}

/** The reports in a file: one after another, or a list of them. */
export function readReports(text: string): Report[] {
  return text.split(/^(?=[{[])/m).filter((s) => s.trim()).flatMap((s) => JSON.parse(s) as Report | Report[]);
}

/** "Worth:8 58" (silver, copper; gold first when there is any) in copper. */
export function worth(facts: string[]): number {
  const n = /^Worth:\s*([\d ]+)$/.exec(facts.find((f) => f.startsWith('Worth:')) ?? '')?.[1]?.trim().split(/\s+/).map(Number) ?? [];
  return n.reduce((sum, x) => sum * 100 + x, 0);
}

/** The game's ranks, as Wowhead words them: 0 normal, 1 elite, 2 rare elite, 3 boss, 4 rare. */
export function rankOf(facts: string[]): number {
  const c = /^Classification: (.+)$/.exec(facts.find((f) => f.startsWith('Classification:')) ?? '')?.[1] ?? '';
  return c === 'Rare Elite' ? 2 : c === 'Boss' ? 3 : c === 'Rare' ? 4 : c === 'Elite' ? 1 : 0;
}

/** "Level: 55 - 57", when the page has it. */
export function levels(facts: string[]): { lv?: [number, number] } {
  const m = /^Level: (\d+)(?: - (\d+))?$/.exec(facts.find((f) => f.startsWith('Level:')) ?? '');
  return m ? { lv: [+m[1]!, +(m[2] ?? m[1])!] } : {};
}

/** A table's items: how many of the corpses looted had each, and how many at a time on average and at most ("1-3": 2, 3). */
export function table(t: Report['wowhead']['tables'][number]): WowheadTable {
  const of = Math.max(0, ...t.rows.map((r) => r.outOf ?? 0));
  const items: WowheadTable['items'] = {};
  for (const r of t.rows) {
    if (r.drops === null || !r.outOf) continue; // no count published
    const [least = 1, most = least] = (r.stack ?? '1').split('-').map(Number);
    items[r.id] = least + most > 2 ? [Math.round((r.drops / r.outOf) * of), (least + most) / 2, most] : [Math.round((r.drops / r.outOf) * of)];
  }
  return { of, items };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = process.argv.slice(2).flatMap((f) => (fs.statSync(f).isDirectory() ? fs.readdirSync(f).filter((n) => n.endsWith('.json')).map((n) => path.join(f, n)) : f));
  if (!files.length) { console.error('usage: npm run wowhead -- <report.json> ...'); process.exit(2); }
  const all = readJson<WowheadFile>(FILE, {});
  let added = 0;
  for (const r of files.flatMap((f) => readReports(fs.readFileSync(f, 'utf8')))) {
    const w = r.wowhead, of = (kind: string): WowheadTable | undefined => { const t = w.tables.find((x) => x.kind === kind); return t && table(t); };
    const drops = of('drops') ?? of('contents'), skin = of('skinning'), coin = worth(w.facts);
    if (!drops && !skin && !coin) { log(`${r.kind} ${r.id} ${w.name}: nothing recorded`); continue; }
    all[`${r.kind}:${r.id}`] = {
      name: w.name, day: w.fetchedAt.slice(0, 10),
      ...(r.kind === 'npc' ? { rank: rankOf(w.facts), ...levels(w.facts) } : {}),
      ...(coin ? { coin } : {}), ...(drops ? { drops } : {}), ...(skin ? { skin } : {}),
      ...((maps) => (maps.length ? { pins: Object.fromEntries(maps.map((m) => [m.name, m.coords])) } : {}))(r.kind === 'object' ? w.maps : w.maps.filter((m) => PLACED.has(m.name))),
    };
    added++;
  }
  const keys = Object.keys(all).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  fs.writeFileSync(FILE, `{\n${keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(all[k])}`).join(',\n')}\n}\n`);
  log(`${added} pages filed, ${keys.length} in ${path.relative(ROOT, FILE)}`);
}
