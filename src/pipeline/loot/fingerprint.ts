import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const HASH_LENGTH = 16;

/** Every file in some folders, and the ones that are named themselves. A name that doesn't exist is left out. */
const listFiles = (names: readonly string[]): readonly string[] =>
  names.flatMap((name) => {
    if (!fs.existsSync(name)) return [];
    return fs.statSync(name).isDirectory() ? listFiles(fs.readdirSync(name).toSorted().map((entry) => path.join(name, entry))) : [name];
  });

/** A short text that changes with the contents of the files, or with the version of the rules that read them. */
const createFingerprint = (names: readonly string[], version: number): string => {
  const hash = crypto.createHash('sha256').update(`version ${version}`);
  for (const file of listFiles(names)) hash.update(path.basename(file)).update(fs.readFileSync(file));
  return hash.digest('hex').slice(0, HASH_LENGTH);
};

export { createFingerprint };
