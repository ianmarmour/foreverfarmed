import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readJson, round, writeJson } from './util.ts';

describe('round', () => {
  it('rounds to the given number of decimals', () => {
    expect(round(1.23456, 2)).toBe(1.23);
    expect(round(1250, -2)).toBe(1300);
  });
});

describe('writeJson and readJson', () => {
  let folder = '';
  beforeEach(() => { folder = fs.mkdtempSync(path.join(os.tmpdir(), 'util-')); });
  afterEach(() => fs.rmSync(folder, { recursive: true }));

  it.each(['plain.json', 'nested/packed.json.gz'])('reads back what it wrote to %s', (name) => {
    const file = path.join(folder, name);

    expect(writeJson(file, { gold: 12 })).toBe(true);
    expect(readJson(file, null)).toEqual({ gold: 12 });
  });

  it('says when the contents did not change', () => {
    const file = path.join(folder, 'same.json');
    writeJson(file, [1, 2]);

    expect(writeJson(file, [1, 2])).toBe(false);
    expect(writeJson(file, [1, 3])).toBe(true);
  });

  it('falls back when there is no file', () => {
    expect(readJson(path.join(folder, 'missing.json'), 'fallback')).toBe('fallback');
  });
});
