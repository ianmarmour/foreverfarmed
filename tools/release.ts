// Makes a release in dist: lints, tests, and builds from an empty dist, then checks that no test ended up in it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');

const runScript = (name: string): void => {
  execFileSync('npm', ['run', name], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
};

fs.rmSync(dist, { recursive: true, force: true });
for (const name of ['lint', 'test', 'build']) runScript(name);

const files = fs.readdirSync(dist, { recursive: true, encoding: 'utf8' });
const tests = files.filter((file) => /\.test\.[jt]sx?$/.test(file));
if (files.length === 0) throw new Error('The build left dist empty.');
if (tests.length > 0) throw new Error(`Tests ended up in dist: ${tests.join(', ')}`);
console.log(`Released ${files.length} files to dist.`);
