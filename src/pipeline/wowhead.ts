// Files pages of Wowhead's WoW Forever database in `source/wowhead.json`, for the mobs, crates, and nodes that the other sources
// know too little of. The pages are read by hand with the wowhead tool in ianmarmour/loot-ledger, and never by the hourly
// refresh:
//
//   wowhead monster -wowhead-only npc:249225 npc:249226 > report.json
//   npm run wowhead -- report.json
//
// A folder of reports works too, as npm can't pass on thousands of names.
import fs from 'node:fs';
import path from 'node:path';
import { readWowheadPages, writeWowheadPages } from './sources/wowhead.ts';
import { filePages } from './wowhead/filing.ts';
import { readPages } from './wowhead/page.ts';

const listReports = (name: string): readonly string[] =>
  fs.statSync(name).isDirectory()
    ? fs
        .readdirSync(name)
        .filter((file) => file.endsWith('.json'))
        .map((file) => path.join(name, file))
    : [name];

const reports = process.argv.slice(2).flatMap(listReports);
if (reports.length === 0) throw new Error('Name the reports: npm run wowhead -- <report.json or folder> ...');
const pages = reports.flatMap((file) => readPages(fs.readFileSync(file, 'utf8')));
const filed = filePages(readWowheadPages(), pages, console.log);
writeWowheadPages(filed);
console.log(`Read ${pages.length} pages. There are ${Object.keys(filed).length} on file.`);
