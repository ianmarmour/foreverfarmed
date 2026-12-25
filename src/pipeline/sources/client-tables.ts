// The game client's own tables, from wago.tools. A new version of the game brings new ones, and Blizzard changes them in
// between, so they are downloaded once a day.
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { z } from 'zod';
import { download, downloadClientTable } from '../requests/download.ts';
import { attempt } from '../fallback.ts';
import { readOptionalData, writeData } from '../files.ts';
import type { PipelineContext } from '../step.ts';
import { type Row, parseTable } from '../table.ts';
import { compareBuilds } from './build.ts';
import { LOCALES } from './languages.ts';

/** The client's tables, except for those that only one step needs. */
const TABLES = ['ItemSparse', 'Item', 'AreaTable', 'Map', 'UiMap', 'Lock', 'FactionTemplate', 'ItemAppearance', 'ItemModifiedAppearance'] as const;
type ClientTable = (typeof TABLES)[number];

/** The tables of one version of the game. */
interface ClientTables {
  readonly build: string;
  readonly folder: string;
}

/** Which part of a table to read. */
interface ReadOptions {
  /** The game's name for a language. Leave it out for English. */
  readonly locale?: string;
  /** The columns to keep, which saves much time for a wide table. */
  readonly columns?: readonly string[];
}

/** `complete.json` in the folder of a version whose tables are all there. */
const completeSchema = z.strictObject({ hotfixes: z.literal(true), at: z.number() });
const buildsSchema = z.object({ wowf: z.array(z.object({ version: z.string() })).min(1) });

/** The tables are downloaded again after this many milliseconds. */
const MAX_AGE = 20 * 3_600_000;
/** Milliseconds between downloads, to go easy on the server. */
const PAUSE = 500;
const FILES = [...TABLES.map((table) => ({ table, locale: '' })), ...[...LOCALES.values()].map((locale) => ({ table: 'ItemSparse', locale }))];

const createFileName = (table: string, locale: string): string => (locale ? `${table}.${locale}.csv` : `${table}.csv`);

/** When the tables in a folder were downloaded, or null when some are missing. */
const findDownloadTime = (folder: string): number | null => {
  const hasAll = FILES.every(({ table, locale }) => fs.existsSync(path.join(folder, createFileName(table, locale))));
  return hasAll ? (readOptionalData(path.join(folder, 'complete.json'), completeSchema)?.at ?? null) : null;
};

/** The newest version of WoW Forever, as wago.tools knows it. */
const fetchNewestBuild = async (): Promise<string | null> => {
  const file = await download('https://wago.tools/api/builds');
  return file ? (buildsSchema.parse(JSON.parse(file.toString('utf8'))).wowf[0]?.version ?? null) : null;
};

/** Downloads every table next to the old ones, and swaps the folders when all are there. */
const replaceTables = async (root: string, build: string, { log }: PipelineContext): Promise<string> => {
  const draft = path.join(root, `${build}.tmp`);
  fs.rmSync(draft, { recursive: true, force: true });
  fs.mkdirSync(draft, { recursive: true });
  for (const { table, locale } of FILES) {
    fs.writeFileSync(path.join(draft, createFileName(table, locale)), await downloadClientTable(table, build, { locale, hasHotfixes: true }));
    await setTimeout(PAUSE);
  }
  writeData(path.join(draft, 'complete.json'), completeSchema, { hotfixes: true, at: Date.now() });
  for (const name of fs.readdirSync(root).filter((other) => path.join(root, other) !== draft)) fs.rmSync(path.join(root, name), { recursive: true, force: true });
  fs.renameSync(draft, path.join(root, build));
  log(`The client's tables of ${build} are new`);
  return build;
};

/** Finds the client's tables, and downloads them when they are a day old or when there is a new version of the game. */
const updateClientTables = async (context: PipelineContext): Promise<ClientTables> => {
  const root = path.join(context.stateFolder, 'src/wago');
  const saved = fs.existsSync(root) ? fs.readdirSync(root).filter((name) => findDownloadTime(path.join(root, name)) !== null).toSorted(compareBuilds) : [];
  const last = saved.at(-1) ?? null;
  const newest = (await attempt(context, { task: fetchNewestBuild, consequence: 'The version of the game stays as it was', fallback: null })) ?? last;
  if (!newest) throw new Error('There are no tables of WoW Forever yet, and wago.tools does not answer.');
  const time = findDownloadTime(path.join(root, newest));
  const isFresh = time !== null && Date.now() - time < MAX_AGE;
  const build = isFresh ? newest : await attempt(context, { task: () => replaceTables(root, newest, context), consequence: "The client's tables stay as they were", fallback: last });
  if (!build) throw new Error('There are no tables of WoW Forever yet, and downloading them failed.');
  return { build, folder: path.join(root, build) };
};

const readClientText = ({ folder }: ClientTables, table: ClientTable, locale = ''): string => fs.readFileSync(path.join(folder, createFileName(table, locale)), 'utf8');

const readClientTable = (tables: ClientTables, table: ClientTable, { locale, columns }: ReadOptions = {}): readonly Row[] => parseTable(readClientText(tables, table, locale), columns);

/** Finds the tables that an earlier step downloaded in this run. */
const findClientTables = ({ stateFolder }: PipelineContext): ClientTables => {
  const root = path.join(stateFolder, 'src/wago');
  const build = fs.existsSync(root) ? fs.readdirSync(root).filter((name) => findDownloadTime(path.join(root, name)) !== null).toSorted(compareBuilds).at(-1) : null;
  if (!build) throw new Error('There are no tables of the game client yet. Run npm run pipeline -- loot first.');
  return { build, folder: path.join(root, build) };
};

export { findClientTables, readClientTable, readClientText, updateClientTables };
export type { ClientTable, ClientTables };
