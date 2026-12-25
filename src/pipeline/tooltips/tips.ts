// Writes every item's tooltip in each language, `tips/<language>/<n>.json`. The client's tables are looked at once a day,
// and the texts are made again when one of them changed.
import crypto from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import { type TooltipLine, tooltipsSchema } from '../../schema/catalog.ts';
import { itemsSchema } from '../../schema/item.ts';
import { countTo, runInBatches } from '../requests/batch.ts';
import { downloadClientTable } from '../requests/download.ts';
import { attempt } from '../fallback.ts';
import { readData, readOptionalData, writeData } from '../files.ts';
import { type ClientTables, findClientTables, readClientTable, readClientText } from '../sources/client-tables.ts';
import { LOCALES } from '../sources/languages.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { type Row, type Tables, getRows, parseTable, readNumber } from '../table.ts';
import { type GameNumbers, NUMBER_TABLES, createGameNumbers } from './numbers.ts';
import { type ItemRecord, createTooltip } from './tooltip.ts';
import { TEXT_TABLES, type TextTable, createWords } from './words.ts';

/** Downloaded tables as text, by name. */
type TableTexts<Name extends string> = ReadonlyMap<Name, string>;

/** Everything that is the same for each language. */
interface TipsInput {
  readonly client: ClientTables;
  readonly numbers: GameNumbers;
  readonly english: Tables<TextTable>;
  /** The items that the site shows, in English. */
  readonly items: readonly ItemRecord[];
}

/** Raise it when a change gives other texts. They are then all made again. */
const TIPS_VERSION = 1;
const FILES = 64;
const DOWNLOADS_AT_ONCE = 3;
const DAY = 86_400_000;
const ENGLISH = { language: 'en', locale: '' };
const LANGUAGES = [ENGLISH, ...[...LOCALES].map(([language, locale]) => ({ language, locale }))];

/** `state/tips/done.json`: when the tables were last looked at, and the hashes of what the texts were made from. */
const doneSchema = z.strictObject({ at: z.number(), items: z.string(), tables: z.string() });

const downloadTables = async <Name extends string>(names: readonly Name[], build: string, locale = ''): Promise<TableTexts<Name>> => {
  const texts = await runInBatches(names, DOWNLOADS_AT_ONCE, async (name): Promise<[Name, string]> => [name, await downloadClientTable(name, build, { locale, hasHotfixes: true })]);
  return new Map(texts);
};

const parseTables = <Name extends string>(texts: TableTexts<Name>): Tables<Name> => new Map([...texts].map(([name, text]) => [name, parseTable(text)]));

/** Tells one row of a text table from another. */
const createRowKey = (name: TextTable, row: Row): string => {
  if (name === 'ItemSubClass') return `${row.ClassID}:${row.SubClassID}`;
  return (name === 'GlobalStrings' ? row.BaseTag : row.ID) ?? '';
};

/** Puts a language's texts over the English rows, since its tables can lack what a hotfix added. */
const translateRows = (name: TextTable, english: readonly Row[], local: readonly Row[]): readonly Row[] => {
  const localRows = new Map(local.map((row) => [createRowKey(name, row), row]));
  return english.map((row) => {
    const texts = Object.entries(localRows.get(createRowKey(name, row)) ?? {}).filter(([column, text]) => text && column.endsWith('_lang'));
    return { ...row, ...Object.fromEntries(texts) };
  });
};

const listItems = (client: ClientTables, { dataFolder }: PipelineContext): readonly ItemRecord[] => {
  const known = readData(path.join(dataFolder, 'loot/items.json'), itemsSchema);
  const kinds = new Map(readClientTable(client, 'Item').map((row) => [row.ID, row]));
  return readClientTable(client, 'ItemSparse').flatMap((row) => {
    const kind = kinds.get(row.ID);
    if (!kind || !known.has(readNumber(row, 'ID'))) return [];
    return [{ row, classId: readNumber(kind, 'ClassID'), subclassId: readNumber(kind, 'SubclassID'), flavor: row.Description_lang ?? '' }];
  });
};

const writeTips = (folder: string, tips: ReadonlyMap<number, readonly TooltipLine[]>): void => {
  const files = Map.groupBy(tips, ([itemId]) => itemId % FILES);
  for (const file of countTo(FILES)) {
    const entries = (files.get(file) ?? []).map(([itemId, lines]): [number, TooltipLine[]] => [itemId, [...lines]]);
    writeData(path.join(folder, `${file}.json`), tooltipsSchema, new Map(entries));
  }
};

/** Writes the tooltips of one language. */
const writeLanguage = async ({ language, locale }: (typeof LANGUAGES)[number], input: TipsInput, dataFolder: string): Promise<void> => {
  const { client, numbers, english, items } = input;
  const local = locale ? parseTables(await downloadTables(TEXT_TABLES, client.build, locale)) : english;
  const tables = new Map([...english].map(([name, rows]) => [name, locale ? translateRows(name, rows, getRows(local, name)) : rows]));
  const words = createWords(language, tables);
  const flavors = new Map(locale ? readClientTable(client, 'ItemSparse', { locale, columns: ['ID', 'Description_lang'] }).map((row) => [row.ID, row.Description_lang]) : []);
  const tips = items
    .map((item): [number, readonly TooltipLine[]] => [readNumber(item.row, 'ID'), createTooltip({ numbers, words }, { ...item, flavor: flavors.get(item.row.ID) || item.flavor })])
    .filter(([, lines]) => lines.length > 0);
  writeTips(path.join(dataFolder, 'tips', language), new Map(tips));
};

const hashTexts = (texts: Iterable<string>): string => [...texts].reduce((hash, text) => hash.update(text), crypto.createHash('sha1')).digest('hex');

/** Makes the texts again if a table changed, and returns the hash of the tables. */
const updateTexts = async (client: ClientTables, doneTables: string | null, context: PipelineContext): Promise<string> => {
  const numberTexts = await downloadTables(NUMBER_TABLES, client.build);
  const englishTexts = await downloadTables(TEXT_TABLES, client.build);
  const tablesHash = hashTexts([...numberTexts.values(), ...englishTexts.values()]);
  if (tablesHash === doneTables) return tablesHash;
  const input = { client, numbers: createGameNumbers(parseTables(numberTexts)), english: parseTables(englishTexts), items: listItems(client, context) };
  for (const language of LANGUAGES) await writeLanguage(language, input, context.dataFolder);
  context.log(`${input.items.length} items in ${LANGUAGES.length} languages, from the tables of ${client.build}`);
  return tablesHash;
};

const updateTips = async (context: PipelineContext): Promise<void> => {
  const client = findClientTables(context);
  const doneFile = path.join(context.stateFolder, 'tips/done.json');
  const done = readOptionalData(doneFile, doneSchema);
  const itemsHash = hashTexts([client.build, `tips ${TIPS_VERSION}`, ...LANGUAGES.map(({ locale }) => readClientText(client, 'ItemSparse', locale))]);
  const hasSameItems = done?.items === itemsHash;
  if (hasSameItems && Date.now() - done.at <= DAY) return;
  const tablesHash = await attempt(context, {
    task: () => updateTexts(client, hasSameItems ? done.tables : null, context),
    consequence: 'The tooltips stay as they were',
    fallback: null,
  });
  if (tablesHash) writeData(doneFile, doneSchema, { at: Date.now(), items: itemsHash, tables: tablesHash });
};

const tipsStep: PipelineStep = { name: 'tips', run: updateTips };

export { tipsStep, translateRows };
