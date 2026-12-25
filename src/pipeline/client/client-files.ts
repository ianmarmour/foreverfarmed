// The files and tables of the game client, from wago.tools. Files are kept in a folder for each version of the game, as a new
// version can change any of them.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { runInBatches } from '../requests/batch.ts';
import { downloadClientFile, downloadClientTable } from '../requests/download.ts';
import { findClientTables, readClientTable } from '../sources/client-tables.ts';
import type { PipelineContext } from '../step.ts';
import { type Row, indexRows, parseTable, readNumber } from '../table.ts';

/** Reads the client's files, and downloads each one when it is first asked for. */
interface ClientFiles {
  /** The version of the game. */
  readonly build: string;
  readonly readFile: (fileId: number) => Promise<Buffer>;
  /** Returns the start of a file's SHA-1 hash. */
  readonly hashFile: (fileId: number) => Promise<string>;
  /** Finds the rows of a table that have a value in a column. */
  readonly findRows: (table: string, column: string, value: number) => Promise<readonly Row[]>;
  /** Finds the file ID of a map's index, or 0 when the map has none. */
  readonly findMapIndex: (mapId: number) => number;
}

/** The client's files, with a list of what was read. */
interface TrackedFiles {
  readonly client: ClientFiles;
  /** Lists everything that was read, with a hash of its contents, such as `file:775971=1f0c9a72d3b45e68`. */
  readonly listInputs: () => Promise<readonly string[]>;
}

/** Reading a dungeon takes thousands of files, and wago.tools asks to slow down now and then. */
const PATIENT = { attempts: 8, delay: 1500 };
const DOWNLOADS_AT_ONCE = 6;

const createHash = (contents: Buffer | string): string => crypto.createHash('sha1').update(contents).digest('hex').slice(0, 16);

/** Keeps the result of a task for each key, so that it runs only once. */
const createMemory = <Key, Result>(task: (key: Key) => Promise<Result>): ((key: Key) => Promise<Result>) => {
  const results = new Map<Key, Promise<Result>>();
  return (key) => {
    const result = results.get(key) ?? task(key);
    results.set(key, result);
    return result;
  };
};

/** Finds the folder of a version of the game, and removes those of other versions. */
const prepareFolder = (root: string, build: string): string => {
  const folder = path.join(root, build);
  fs.mkdirSync(folder, { recursive: true });
  for (const name of fs.readdirSync(root).filter((other) => other !== build)) fs.rmSync(path.join(root, name), { recursive: true, force: true });
  return folder;
};

const openClientFiles = (context: PipelineContext): ClientFiles => {
  const tables = findClientTables(context);
  const { build } = tables;
  const folder = prepareFolder(path.join(context.stateFolder, 'client'), build);
  const readFile = async (fileId: number): Promise<Buffer> => {
    const file = path.join(folder, `${fileId}.bin`);
    if (fs.existsSync(file)) return fs.readFileSync(file);
    const contents = await downloadClientFile(fileId, PATIENT);
    fs.writeFileSync(file, contents);
    return contents;
  };
  const readTable = createMemory(async (table: string) => parseTable(await downloadClientTable(table, build)));
  const maps = indexRows(readClientTable(tables, 'Map', { columns: ['ID', 'WdtFileDataID'] }), 'ID');
  return {
    build,
    readFile,
    hashFile: createMemory(async (fileId: number) => createHash(await readFile(fileId))),
    findRows: async (table, column, value) => (await readTable(table)).filter((row) => Number(row[column]) === value),
    findMapIndex: (mapId) => readNumber(maps.get(mapId), 'WdtFileDataID'),
  };
};

/** Hashes something that was read, by its name in the list of what was read. */
const hashInput = async (client: ClientFiles, name: string): Promise<string> => {
  const [kind, first = '', column = '', value = ''] = name.split(':');
  if (kind === 'file') return client.hashFile(Number(first));
  if (kind === 'wdt') return String(client.findMapIndex(Number(first)));
  return createHash(JSON.stringify(await client.findRows(first, column, Number(value))));
};

/** Lists everything that is read from now on. */
const trackClientFiles = (client: ClientFiles): TrackedFiles => {
  const names = new Set<string>();
  return {
    client: {
      ...client,
      readFile: (fileId) => {
        names.add(`file:${fileId}`);
        return client.readFile(fileId);
      },
      findRows: (table, column, value) => {
        names.add(`rows:${table}:${column}:${value}`);
        return client.findRows(table, column, value);
      },
      findMapIndex: (mapId) => {
        names.add(`wdt:${mapId}`);
        return client.findMapIndex(mapId);
      },
    },
    listInputs: () => runInBatches([...names].toSorted(), DOWNLOADS_AT_ONCE, async (name) => `${name}=${await hashInput(client, name)}`),
  };
};

/** Whether everything on a list has the same contents in this version of the game. */
const isUnchanged = async (client: ClientFiles, inputs: readonly string[]): Promise<boolean> => {
  const checks = await runInBatches(inputs, DOWNLOADS_AT_ONCE, async (input) => {
    const [name = '', hash] = input.split('=');
    return (await hashInput(client, name)) === hash;
  });
  return checks.every(Boolean);
};

export { DOWNLOADS_AT_ONCE, isUnchanged, openClientFiles, trackClientFiles };
export type { ClientFiles, TrackedFiles };
