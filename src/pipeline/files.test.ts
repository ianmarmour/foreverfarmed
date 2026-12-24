import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createTable } from '../schema/codec.ts';
import { readData, readOptionalData, writeData } from './files.ts';

const schema = createTable(z.number());
const table = new Map([[7, 1]]);
let folder = '';

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'files-'));
});
afterEach(() => {
  fs.rmSync(folder, { recursive: true });
});

describe('data files', () => {
  it.each(['new/table.json', 'new/table.json.gz'])('reads back %s', (name) => {
    const file = path.join(folder, name);
    writeData(file, schema, table);

    expect(readData(file, schema)).toEqual(table);
    expect(fs.readdirSync(path.dirname(file))).toHaveLength(1);
  });

  it('leaves an unchanged file alone', () => {
    const file = path.join(folder, 'table.json');
    writeData(file, schema, table);
    fs.utimesSync(file, 1, 1);
    writeData(file, schema, table);

    expect(fs.statSync(file).mtimeMs).toBe(1000);
  });

  it('gives null for a file that is not there', () => {
    expect(readOptionalData(path.join(folder, 'none.json'), schema)).toBeNull();
  });

  it('names a file with unexpected contents', () => {
    const file = path.join(folder, 'broken.json');
    fs.writeFileSync(file, '{"7":"one"}');

    expect(() => readData(file, schema)).toThrow(/broken\.json has unexpected contents/);
  });
});
