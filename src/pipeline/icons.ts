// Item icons as a few sprite sheets (public/data/icons/*.webp + public/data/icons.json), because the page is served
// where it can't load images from other sites. Icons come from Blizzard's render CDN, keyed by the icon file id in
// Forever's client (items.json); one the CDN doesn't have is read from the client's own picture file (wago.tools).
// Downloaded icons are kept in state/icons/ and the order of icons on the sheets is stable, so a new icon only
// changes the last sheet.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { Icons, Items } from '../shared/types.d.ts';
import { readBlp } from './lib/blp.ts';
import { OUT, STATE, fetchRetry, logger, readJson, writeJson } from './lib/util.ts';

const CDN = 'https://render.worldofwarcraft.com/forever-us/icons/56/';
const SIZE = 48; // px per icon on the sheet (shown at 16 to 56 px)
const COLS = 32;
const PER_SHEET = COLS * COLS;
const CLIENT = 'https://wago.tools/api/casc/';
const RETRY = 3 * 86400;
const log = logger('icons');

const dir = path.join(STATE, 'icons');
const rawDir = path.join(dir, 'raw');
fs.mkdirSync(rawDir, { recursive: true });
const items = readJson<Items>(path.join(OUT, 'loot/items.json'), {});

/* ---------- download ---------- */
const want = new Set<string>();
for (const it of Object.values(items)) if (it[3]) want.add(it[3]);
const failFile = path.join(dir, 'failed.json');
const failed = readJson<Record<string, number>>(failFile, {});
const now = Math.floor(Date.now() / 1000);
const have = (k: string): boolean => fs.existsSync(path.join(rawDir, `${k}.jpg`));
const todo = [...want].filter((k) => !have(k) && !(failed[k] && now - failed[k] < RETRY));
let got = 0;
for (let i = 0; i < todo.length; i += 8) {
  await Promise.all(todo.slice(i, i + 8).map(async (k) => {
    try {
      const res = await fetchRetry(CDN + encodeURIComponent(k) + '.jpg');
      let jpg = res.ok ? Buffer.from(await res.arrayBuffer()) : null;
      if (!jpg) {
        const own = await fetchRetry(CLIENT + k);
        if (!own.ok) throw new Error(`HTTP ${own.status}`);
        const img = readBlp(Buffer.from(await own.arrayBuffer()));
        jpg = await sharp(img.rgba, { raw: { width: img.width, height: img.height, channels: 4 } }).flatten({ background: '#000' }).resize(56, 56).jpeg({ quality: 90 }).toBuffer();
      }
      fs.writeFileSync(path.join(rawDir, `${k}.jpg`), jpg);
      delete failed[k];
      got++;
    } catch {
      failed[k] = now;
    }
  }));
}
writeJson(failFile, failed);
if (todo.length) log(`downloaded ${got} of ${todo.length} new icons`);

/* ---------- sheets ---------- */
const orderFile = path.join(dir, 'order.json');
const order = readJson<string[]>(orderFile, []);
const placed = new Set(order);
for (const k of [...want].sort()) if (!placed.has(k) && have(k)) order.push(k);
writeJson(orderFile, order);

const outDir = path.join(OUT, 'icons');
fs.mkdirSync(outDir, { recursive: true });
const sheets: string[] = [];
for (let s = 0; s * PER_SHEET < order.length; s++) {
  const keys = order.slice(s * PER_SHEET, (s + 1) * PER_SHEET);
  const name = `${s}-${crypto.createHash('sha256').update(keys.join(',')).digest('hex').slice(0, 8)}.webp`;
  sheets.push(name);
  if (fs.existsSync(path.join(outDir, name))) continue;
  const tiles = await Promise.all(keys.map(async (k, i) => ({
    input: await sharp(path.join(rawDir, `${k}.jpg`)).resize(SIZE, SIZE).toBuffer(),
    left: (i % COLS) * SIZE,
    top: Math.floor(i / COLS) * SIZE,
  })));
  const rows = Math.ceil(keys.length / COLS);
  await sharp({ create: { width: COLS * SIZE, height: rows * SIZE, channels: 3, background: '#000' } })
    .composite(tiles).webp({ quality: 72 }).toFile(path.join(outDir, name));
  log(`wrote sheet ${name} (${keys.length} icons)`);
}
for (const f of fs.readdirSync(outDir)) if (!sheets.includes(f)) fs.rmSync(path.join(outDir, f));

const at: Icons['at'] = {};
order.forEach((k, i) => (at[k] = [Math.floor(i / PER_SHEET), i % PER_SHEET]));
const icons: Icons = { size: SIZE, cols: COLS, sheets, at };
writeJson(path.join(OUT, 'icons.json'), icons);
log(`${order.length} icons on ${sheets.length} sheets`);
