// Draws item pictures as a few large sheets, `icons/*.webp`, with the place of each in `icons.json`. Pictures come from
// Blizzard's picture server, or from the game client for items too new for it. Their order never changes, so that a new
// picture only changes the last sheet.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { iconSheetsSchema } from '../../schema/catalog.ts';
import { itemsSchema } from '../../schema/item.ts';
import { runInBatches, splitIntoBatches } from '../requests/batch.ts';
import { download, downloadClientFile } from '../requests/download.ts';
import { attempt } from '../fallback.ts';
import { readData, readOptionalData, writeData } from '../files.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { decodeTexture } from './texture.ts';

const PICTURE_SERVER = 'https://render.worldofwarcraft.com/forever-us/icons/56/';
/** The size of a downloaded picture, and of one on a sheet, in pixels. */
const DOWNLOAD_SIZE = 56;
const SIZE = 48;
const COLUMNS = 32;
const PER_SHEET = COLUMNS * COLUMNS;
const DOWNLOADS_AT_ONCE = 8;
/** Seconds until a picture that couldn't be found is looked for again. */
const RETRY_AFTER = 3 * 86_400;

const orderSchema = z.array(z.string());
/** When each missing picture was last looked for, in Unix seconds. */
const missingSchema = z.record(z.string(), z.number());

const findIconFile = (stateFolder: string, icon: string): string => path.join(stateFolder, 'icons/raw', `${icon}.jpg`);

const readClientIcon = async (icon: string): Promise<Buffer> => {
  const { rgba, width, height } = decodeTexture(await downloadClientFile(icon));
  return sharp(rgba, { raw: { width, height, channels: 4 } }).flatten({ background: '#000' }).resize(DOWNLOAD_SIZE, DOWNLOAD_SIZE).jpeg({ quality: 90 }).toBuffer();
};

/** Downloads a picture, and returns whether it worked. */
const saveIcon = (icon: string, context: PipelineContext): Promise<boolean> =>
  attempt(context, {
    task: async () => {
      const picture = (await download(`${PICTURE_SERVER}${encodeURIComponent(icon)}.jpg`)) ?? (await readClientIcon(icon));
      fs.writeFileSync(findIconFile(context.stateFolder, icon), picture);
      return true;
    },
    consequence: `Icon ${icon} is missing for now`,
    fallback: false,
  });

/** Downloads the pictures that aren't here yet, except those that were missing in the last days. */
const saveNewIcons = async (icons: readonly string[], context: PipelineContext): Promise<void> => {
  const { stateFolder } = context;
  const missingFile = path.join(stateFolder, 'icons/failed.json');
  const missing = readOptionalData(missingFile, missingSchema) ?? {};
  const now = Math.floor(Date.now() / 1000);
  const wanted = icons.filter((icon) => !fs.existsSync(findIconFile(stateFolder, icon)) && now - (missing[icon] ?? 0) >= RETRY_AFTER);
  const results = await runInBatches(wanted, DOWNLOADS_AT_ONCE, async (icon) => ({ icon, isSaved: await saveIcon(icon, context) }));
  const saved = new Set(results.filter(({ isSaved }) => isSaved).map(({ icon }) => icon));
  const stillMissing = Object.entries(missing).filter(([icon]) => !saved.has(icon));
  const nowMissing = results.filter(({ isSaved }) => !isSaved).map(({ icon }): [string, number] => [icon, now]);
  writeData(missingFile, missingSchema, Object.fromEntries([...stillMissing, ...nowMissing]));
  if (wanted.length > 0) context.log(`Downloaded ${saved.size} of ${wanted.length} new icons.`);
};

/** Puts new pictures after the ones that already have a place. */
const updateOrder = (icons: readonly string[], stateFolder: string): readonly string[] => {
  const orderFile = path.join(stateFolder, 'icons/order.json');
  const known = readOptionalData(orderFile, orderSchema) ?? [];
  const placed = new Set(known);
  const added = icons.filter((icon) => !placed.has(icon) && fs.existsSync(findIconFile(stateFolder, icon))).toSorted();
  const order = [...known, ...added];
  writeData(orderFile, orderSchema, order);
  return order;
};

const drawSheet = async (icons: readonly string[], file: string, stateFolder: string): Promise<void> => {
  const pictures = icons.map(async (icon, index) => ({
    input: await sharp(findIconFile(stateFolder, icon)).resize(SIZE, SIZE).toBuffer(),
    left: (index % COLUMNS) * SIZE,
    top: Math.floor(index / COLUMNS) * SIZE,
  }));
  const rows = Math.ceil(icons.length / COLUMNS);
  await sharp({ create: { width: COLUMNS * SIZE, height: rows * SIZE, channels: 3, background: '#000' } })
    .composite(await Promise.all(pictures))
    .webp({ quality: 72 })
    .toFile(file);
};

/** Draws the sheets that changed, and returns the file names of all of them. */
const drawSheets = async (order: readonly string[], { dataFolder, stateFolder }: PipelineContext): Promise<readonly string[]> => {
  const folder = path.join(dataFolder, 'icons');
  fs.mkdirSync(folder, { recursive: true });
  const sheets = splitIntoBatches(order, PER_SHEET).map((icons, sheet) => {
    const hash = crypto.createHash('sha256').update(icons.join(',')).digest('hex').slice(0, 8);
    return { icons, name: `${sheet}-${hash}.webp` };
  });
  for (const { icons, name } of sheets) {
    const file = path.join(folder, name);
    if (!fs.existsSync(file)) await drawSheet(icons, file, stateFolder);
  }
  const names = sheets.map(({ name }) => name);
  for (const name of fs.readdirSync(folder)) if (!names.includes(name)) fs.rmSync(path.join(folder, name));
  return names;
};

const updateIcons = async (context: PipelineContext): Promise<void> => {
  const { dataFolder, stateFolder, log } = context;
  fs.mkdirSync(path.join(stateFolder, 'icons/raw'), { recursive: true });
  const items = readData(path.join(dataFolder, 'loot/items.json'), itemsSchema);
  const icons = [...new Set([...items.values()].flatMap(({ icon }) => icon ?? []))];
  await saveNewIcons(icons, context);
  const order = updateOrder(icons, stateFolder);
  const sheets = await drawSheets(order, context);
  const spots = Object.fromEntries(order.map((icon, index) => [icon, { sheet: Math.floor(index / PER_SHEET), position: index % PER_SHEET }]));
  writeData(path.join(dataFolder, 'icons.json'), iconSheetsSchema, { size: SIZE, columns: COLUMNS, sheets, spots });
  log(`${order.length} icons on ${sheets.length} sheets`);
};

const iconsStep: PipelineStep = { name: 'icons', run: updateIcons };

export { iconsStep };
