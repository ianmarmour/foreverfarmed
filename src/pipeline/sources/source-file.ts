// Keeps a copy of the files that other projects publish, in `state/src`. A file is downloaded again only when it changed, so
// a refresh costs each server a few small requests.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { downloadNewer } from '../requests/download.ts';
import { attempt } from '../fallback.ts';
import { readOptionalData, writeData } from '../files.ts';
import type { PipelineContext } from '../step.ts';

/** A file to keep a copy of. */
interface SourceFile {
  readonly url: string;
  /** Where the copy goes, from `state/src`. */
  readonly name: string;
}

/** `state/src/etags.json`: the version of each copy, as its server named it. */
const etagsSchema = z.record(z.string(), z.string());

const updateCopy = async ({ url, name }: SourceFile, { stateFolder, log }: PipelineContext): Promise<void> => {
  const folder = path.join(stateFolder, 'src');
  const file = path.join(folder, name);
  const etagsFile = path.join(folder, 'etags.json');
  const etags = readOptionalData(etagsFile, etagsSchema) ?? {};
  const newer = await downloadNewer(url, fs.existsSync(file) ? (etags[name] ?? null) : null);
  if (!newer) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, newer.contents);
  if (newer.etag) writeData(etagsFile, etagsSchema, { ...etags, [name]: newer.etag });
  log(`${name} is new (${(newer.contents.length / 1e6).toFixed(1)} MB)`);
};

/** The text of the last copy, without asking the server for a newer one, or null when there is none. */
const readCopy = ({ name }: SourceFile, { stateFolder }: Pick<PipelineContext, 'stateFolder'>): string | null => {
  const file = path.join(stateFolder, 'src', name);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
};

/** The text of a file, from the last copy when its server doesn't answer, or null when there is no copy either. */
const readOptionalSource = async (source: SourceFile, context: PipelineContext): Promise<string | null> => {
  await attempt(context, { task: () => updateCopy(source, context), consequence: `${source.name} stays as it was`, fallback: undefined });
  return readCopy(source, context);
};

const readSource = async (source: SourceFile, context: PipelineContext): Promise<string> => {
  const text = await readOptionalSource(source, context);
  if (text === null) throw new Error(`There is no copy of ${source.url} yet, and it can't be downloaded.`);
  return text;
};

export { readCopy, readOptionalSource, readSource };
export type { SourceFile };
