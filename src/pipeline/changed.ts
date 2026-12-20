// Which site files changed since the last publish to the Claude artifact, so an hourly run republishes only those.
//   node src/pipeline/changed.ts            print {batches: [[{as, path}...]...], remove: [...]} as JSON
//   node src/pipeline/changed.ts --commit   record the current files as published (run after publishing)
// The record lives in .artifact/published.json (kept in the artifact branch, which only the artifact publisher pushes).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, STATE, readJson, writeJson } from './lib/util.ts';

const PUBLIC = path.join(ROOT, 'public');
const RECORD = path.join(ROOT, '.artifact', 'published.json');
const LEGACY = path.join(STATE, 'published.json'); // where the record lived before it got its own branch
const MAX_FILES = 200; // per publish call (the tool takes up to 256)
const MAX_BYTES = 48 * 1024 * 1024; // per publish call (the tool takes up to 64 MiB)

function walk(dir: string, rel = ''): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(path.join(dir, e.name), r));
    else if (!e.name.endsWith('.tmp')) out.push(r);
  }
  return out;
}

const files = walk(PUBLIC).sort((a, b) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.localeCompare(b)));
const now: Record<string, string> = {};
for (const f of files) now[f] = crypto.createHash('sha256').update(fs.readFileSync(path.join(PUBLIC, f))).digest('hex');
const before = readJson<Record<string, string>>(fs.existsSync(RECORD) ? RECORD : LEGACY, {});

if (process.argv.includes('--commit')) {
  writeJson(RECORD, now);
  fs.rmSync(LEGACY, { force: true });
  console.log(`recorded ${files.length} files as published`);
} else {
  const batches: { as: string; path: string }[][] = [];
  let batch: { as: string; path: string }[] = [], bytes = 0;
  for (const f of files) {
    if (before[f] === now[f]) continue;
    const size = fs.statSync(path.join(PUBLIC, f)).size;
    if (batch.length >= MAX_FILES || (batch.length && bytes + size > MAX_BYTES)) {
      batches.push(batch);
      batch = [];
      bytes = 0;
    }
    batch.push({ as: f, path: path.join(PUBLIC, f) });
    bytes += size;
  }
  if (batch.length) batches.push(batch);
  const remove = Object.keys(before).filter((f) => !(f in now));
  console.log(JSON.stringify({ changed: batches.reduce((s, b) => s + b.length, 0), batches, remove }, null, 1));
}
