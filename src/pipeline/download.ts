// Downloads files from the servers that the pipeline reads.
import { retry } from './retry.ts';

const RETRIES = { attempts: 3, delay: 1500 };
/** What servers answer for a file that they don't have. */
const MISSING: ReadonlySet<number> = new Set([403, 404]);

/** Downloads a file, or returns null when the server doesn't have it. */
const download = (url: string): Promise<Buffer | null> =>
  retry(async () => {
    const response = await fetch(url);
    if (MISSING.has(response.status)) return null;
    if (!response.ok) throw new Error(`${url} failed: HTTP ${response.status}.`);
    return Buffer.from(await response.arrayBuffer());
  }, RETRIES);

/** Downloads one of the game client's own files by its file ID. */
const downloadClientFile = async (fileId: number | string): Promise<Buffer> => {
  const file = await download(`https://wago.tools/api/casc/${fileId}`);
  if (!file) throw new Error(`wago.tools doesn't have the client file ${fileId}.`);
  return file;
};

/** Downloads a table of the game client as comma-separated text. */
const downloadClientTable = async (name: string, build: string): Promise<string> => {
  const file = await download(`https://wago.tools/db2/${name}/csv?build=${build}`);
  const text = file?.toString('utf8') ?? '';
  if (!/^(\w+,)*ID,/.test(text)) throw new Error(`wago.tools doesn't have the table ${name} of build ${build}.`);
  return text;
};

export { download, downloadClientFile, downloadClientTable };
