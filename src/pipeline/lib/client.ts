// WoW Forever's own client files, from wago.tools by file id: kept in a folder while the client's build stays the same,
// fetched again after a new one (any file may have changed).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { type Row, parseTable } from '../table.ts';
import { fetchRetry } from './util.ts';

const WAGO = 'https://wago.tools';
const KNOWN_WDT: Record<number, number> = { 0: 775971, 1: 782779 }; // Eastern Kingdoms, Kalimdor
const sha = (b: Buffer | string): string => crypto.createHash('sha1').update(b).digest('hex').slice(0, 16);

export interface ClientFiles {
  build: string;
  /** the client's build is the one the last run saw */
  sameBuild: boolean;
  file: (id: number, name?: string) => Promise<Buffer>;
  /** "name=hash of its content" */
  shaOf: (id: number, name?: string) => Promise<string>;
  /** the rows of a table of the client's database (DB2) that have a value in a column */
  rows: (table: string, column: string, value: number) => Promise<readonly Row[]>;
  /** a map's WDT (its tile index): file id, 0 if it has none */
  wdtOf: (map: number) => Promise<number>;
}

/** The client's files, kept in `dir`; `last` is the build the last run saw (another one now empties the folder). */
export async function clientFiles(dir: string, last: string | undefined, log: (...a: unknown[]) => void): Promise<ClientFiles> {
  fs.mkdirSync(dir, { recursive: true });
  let build = '';
  try {
    const res = await fetchRetry(`${WAGO}/api/builds`);
    build = ((await res.json()) as { wowf?: { version: string }[] }).wowf?.[0]?.version ?? '';
  } catch (e) {
    log(`builds: ${e instanceof Error ? e.message : e}`);
  }
  build ||= last ?? '';
  const sameBuild = last === build;
  if (!sameBuild) for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { force: true });
  const hashes = new Map<string, string>(), tables = new Map<string, Promise<readonly Row[]>>();
  const file = async (id: number, name = `${id}.bin`): Promise<Buffer> => {
    const f = path.join(dir, name);
    if (fs.existsSync(f)) return fs.readFileSync(f);
    const res = await fetchRetry(`${WAGO}/api/casc/${id}`, {}, 8); // patient: thousands of model files, and wago.tools rate-limits
    if (!res.ok) throw new Error(`file ${id}: HTTP ${res.status}`);
    const b = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(f, b);
    return b;
  };
  const table = (name: string): Promise<readonly Row[]> => {
    let t = tables.get(name);
    if (!t) tables.set(name, (t = fetchRetry(`${WAGO}/db2/${name}/csv${build ? `?build=${build}` : ''}`).then(async (res) => { if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`); return parseTable(await res.text()); })));
    return t;
  };
  return {
    build, sameBuild, file,
    rows: async (name, column, value) => (await table(name)).filter((r) => Number(r[column]) === value),
    shaOf: async (id, name = `${id}.bin`) => {
      let h = hashes.get(name);
      if (!h) hashes.set(name, (h = sha(await file(id, name))));
      return `${name}=${h}`;
    },
    wdtOf: async (map) => KNOWN_WDT[map] ?? (Number((await table('Map').catch((e: unknown) => { log(`Map table: ${e instanceof Error ? e.message : e}`); return [] as Row[]; })).find((r) => Number(r.ID) === map)?.WdtFileDataID) || 0),
  };
}

/** The same files, noting what's asked of them: `inputs` lists it with its content, and `same` tells whether such a list
 *  is still what the client has (after a new build). */
export function noting(client: ClientFiles): { client: ClientFiles; inputs: () => Promise<string[]> } {
  const asked = new Set<string>();
  return {
    client: {
      ...client,
      file: (id, name) => { asked.add(`file:${id}`); return client.file(id, name); },
      rows: (table, column, value) => { asked.add(`rows:${table}:${column}:${value}`); return client.rows(table, column, value); },
      wdtOf: (map) => { asked.add(`wdt:${map}`); return client.wdtOf(map); },
    },
    inputs: () => inParallel([...asked].sort(), 6, async (a) => `${a}=${await contentOf(client, a)}`),
  };
}
async function contentOf(client: ClientFiles, asked: string): Promise<string> {
  const [kind, a = '', b = '', c = ''] = asked.split(':');
  if (kind === 'file') return (await client.shaOf(+a)).split('=')[1]!;
  return kind === 'wdt' ? String(await client.wdtOf(+a)) : sha(JSON.stringify(await client.rows(a, b, +c)));
}
export const same = async (client: ClientFiles, inputs: string[]): Promise<boolean> => (await inParallel(inputs, 6, async (i) => { const [asked, was] = i.split('='); return (await contentOf(client, asked!)) === was; })).every(Boolean);

/** f over every item, at most `limit` at a time, results in order. */
export async function inParallel<T, R>(items: T[], limit: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await f(items[i]!); } }));
  return out;
}
