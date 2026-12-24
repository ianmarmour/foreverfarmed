// Reads and writes the data files through their schemas. A name that ends in `.gz` is compressed.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { z } from 'zod';

const readText = (file: string): string => {
  const stored = fs.readFileSync(file);
  return (file.endsWith('.gz') ? zlib.gunzipSync(stored) : stored).toString('utf8');
};

/** Reads a file that has to be there. */
const readData = <Schema extends z.ZodType>(file: string, schema: Schema): z.output<Schema> => {
  const { data, error } = schema.safeParse(JSON.parse(readText(file)));
  if (error) throw new Error(`${file} has unexpected contents. ${z.prettifyError(error)}`, { cause: error });
  return data;
};

/** Reads a file that a first run doesn't have yet. */
const readOptionalData = <Schema extends z.ZodType>(file: string, schema: Schema): z.output<Schema> | null =>
  fs.existsSync(file) ? readData(file, schema) : null;

/** Writes a file in one move, so that a stopped run never leaves half of one. An unchanged file keeps its date. */
const writeData = <Schema extends z.ZodType>(file: string, schema: Schema, value: z.output<Schema>): void => {
  const text = JSON.stringify(schema.encode(value));
  if (fs.existsSync(file) && readText(file) === text) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, file.endsWith('.gz') ? zlib.gzipSync(text) : text);
  fs.renameSync(`${file}.tmp`, file);
};

export { readData, readOptionalData, writeData };
