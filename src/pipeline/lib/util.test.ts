import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { groupBy, readJson, round, surprise, writeJson } from './util.ts';

describe('round', () => {
  it('rounds to the given number of decimals', () => {
    expect(round(1.23456, 2)).toBe(1.23);
    expect(round(1250, -2)).toBe(1300);
  });
});

describe('groupBy', () => {
  it('keeps the order of the values in each group', () => {
    const groups = groupBy([3, 1, 4, 1, 5], (value) => value % 2 === 0);

    expect(groups.get(true)).toEqual([4]);
    expect(groups.get(false)).toEqual([3, 1, 1, 5]);
  });
});

describe('surprise', () => {
  it('is zero when the drops match the rate', () => {
    expect(surprise(10, 100, 0.1)).toBeCloseTo(0);
  });

  it('is zero without corpses', () => {
    expect(surprise(0, 0, 0.5)).toBe(0);
  });

  it('grows with the number of corpses at the same rate', () => {
    expect(surprise(230, 1890, 0.0016)).toBeCloseTo(10 * surprise(23, 189, 0.0016));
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
