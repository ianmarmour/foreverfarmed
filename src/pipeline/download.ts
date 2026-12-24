// Downloads files from the servers that the pipeline reads.
import { type RetryLimits, retry } from './retry.ts';

const RETRIES: RetryLimits = { attempts: 3, delay: 1500 };
/** What servers answer for a file that they don't have. */
const MISSING: ReadonlySet<number> = new Set([403, 404]);

/** Downloads a file, or returns null when the server doesn't have it. */
const download = (url: string, retries = RETRIES): Promise<Buffer | null> =>
  retry(async () => {
    const response = await fetch(url);
    if (MISSING.has(response.status)) return null;
    if (!response.ok) throw new Error(`${url} failed: HTTP ${response.status}.`);
    return Buffer.from(await response.arrayBuffer());
  }, retries);

/** The newest version of a file. */
interface NewerFile {
  readonly contents: Buffer;
  /** What the server calls this version. */
  readonly etag: string | null;
}

/** Downloads a file if the server has another version than this one, and returns null if it doesn't. */
const downloadNewer = (url: string, etag: string | null): Promise<NewerFile | null> =>
  retry(async () => {
    const response = await fetch(url, { headers: etag ? { 'If-None-Match': etag } : {} });
    if (response.status === 304) return null;
    if (!response.ok) throw new Error(`${url} failed: HTTP ${response.status}.`);
    return { contents: Buffer.from(await response.arrayBuffer()), etag: response.headers.get('etag') };
  }, RETRIES);

/** Downloads one of the game client's own files by its file ID. */
const downloadClientFile = async (fileId: number | string, retries = RETRIES): Promise<Buffer> => {
  const file = await download(`https://wago.tools/api/casc/${fileId}`, retries);
  if (!file) throw new Error(`wago.tools doesn't have the client file ${fileId}.`);
  return file;
};

/** Which version of a table to download. */
interface TableOptions {
  /** The language of its texts, such as `deDE`. Leave it out for English. */
  readonly locale?: string;
  /** Whether to add what Blizzard changed since the build came out. */
  readonly hasHotfixes?: boolean;
}

/** Downloads a table of the game client as comma-separated text. */
const downloadClientTable = async (name: string, build: string, { locale, hasHotfixes }: TableOptions = {}): Promise<string> => {
  const query = [`build=${build}`, ...(locale ? [`locale=${locale}`] : []), ...(hasHotfixes ? ['useHotfixes'] : [])];
  const file = await download(`https://wago.tools/db2/${name}/csv?${query.join('&')}`);
  const text = file?.toString('utf8') ?? '';
  if (!/^(\w+,)*ID,/.test(text)) throw new Error(`wago.tools doesn't have the table ${name} of build ${build}.`);
  return text;
};

export { download, downloadClientFile, downloadClientTable, downloadNewer };
