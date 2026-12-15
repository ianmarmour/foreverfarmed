// Item icons as a few sprite sheets (public/data/icons/*.webp + public/data/icons.json), because the page is served
// where it can't load images from other sites. Icons come from Blizzard's render CDN, keyed by the icon file id in
// Forever's client (items.json); items without one are looked up once in the Blizzard API's item media.
// Downloaded icons are kept in state/icons/ and the order of icons on the sheets is stable, so a new icon only
// changes the last sheet.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { Icons, Items } from '../shared/types.d.ts';
import { api, token } from './lib/blizzard.ts';
import { OUT, STATE, fetchRetry, logger, readJson, writeJson } from './lib/util.ts';

const CDN = 'https://render.worldofwarcraft.com/forever-us/icons/56/';
const SIZE = 48; // px per icon on the sheet (shown at 16 to 56 px)
const COLS = 32;
const PER_SHEET = COLS * COLS;
const MEDIA_BUDGET = 400; // item media lookups per run
const RETRY = 3 * 86400;
const log = logger('icons');

const dir = path.join(STATE, 'icons');
const rawDir = path.join(dir, 'raw');
fs.mkdirSync(rawDir, { recursive: true });
const items = readJson<Items>(path.join(OUT, 'loot/items.json'), {});

/* ---------- icons for items the client tables have no icon for ---------- */
const mediaFile = path.join(STATE, 'icons.json'); // item -> icon URL ('' = Blizzard has none)
const media = readJson<Record<string, string>>(mediaFile, {});
const missing = Object.keys(items).filter((id) => !items[id]?.[3] && !(id in media)).slice(0, MEDIA_BUDGET);
if (missing.length) {
  try {
    const tok = await token();
    for (const id of missing) {
      const r = await api<{ assets?: { key: string; value: string }[] }>(tok, 'us', `/data/wow/media/item/${id}?namespace=static-forever-us`, 1).catch(() => null);
      media[id] = r?.body.assets?.find((a) => a.key === 'icon')?.value ?? '';
    }
    writeJson(mediaFile, media);
    log(`looked up ${missing.length} item icons in the Blizzard API`);
  } catch (e) {
    log(`Blizzard API unavailable (${e instanceof Error ? e.message : e}): item icon lookups wait for the next run`);
  }
}
/** The icon key of a media URL: its file name (icon names and file ids both work on the CDN). */
const keyOf = (url: string): string => path.basename(new URL(url).pathname, '.jpg');
const byItem: Record<string, string> = {};
for (const [id, url] of Object.entries(media)) if (url && items[id] && !items[id][3]) byItem[id] = keyOf(url);

/* ---------- download ---------- */
const want = new Set<string>();
for (const it of Object.values(items)) if (it[3]) want.add(it[3]);
for (const k of Object.values(byItem)) want.add(k);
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      fs.writeFileSync(path.join(rawDir, `${k}.jpg`), Buffer.from(await res.arrayBuffer()));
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
const icons: Icons = { size: SIZE, cols: COLS, sheets, at, items: byItem };
writeJson(path.join(OUT, 'icons.json'), icons);
log(`${order.length} icons on ${sheets.length} sheets`);
