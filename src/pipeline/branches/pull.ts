// Copies the files of the saved branches into place.
import fs from 'node:fs';
import path from 'node:path';
import { writeData } from '../files.ts';
import { runGit } from './git.ts';
import { type BranchPlace, type SavedBranch, findPulledFile, findWorkFolder, pulledBranchSchema } from './saved-branches.ts';

/** Copies what a branch holds from one folder to another. */
const copyContents = ({ contents, omitted }: SavedBranch, from: string, to: string): void => {
  const isKept = (file: string): boolean => !omitted.includes(path.relative(from, file).split(path.sep).join('/'));
  for (const entry of contents) {
    const source = path.join(from, entry);
    if (fs.existsSync(source)) fs.cpSync(source, path.join(to, entry), { recursive: true, filter: isKept });
  }
};

const pullBranch = (branch: SavedBranch, place: BranchPlace): void => {
  const { root, log } = place;
  const { name } = branch;
  const origin = runGit(root, 'remote', 'get-url', 'origin');
  const clone = path.join(findWorkFolder(place), name);
  fs.rmSync(findPulledFile(place, branch), { force: true });
  fs.rmSync(clone, { recursive: true, force: true });
  if (!runGit(root, 'ls-remote', origin, `refs/heads/${name}`)) {
    log(`there is no ${name} branch yet, so this run starts without one`);
    return;
  }
  fs.mkdirSync(findWorkFolder(place), { recursive: true });
  runGit(root, 'clone', '--quiet', '--depth', '1', '--single-branch', '--branch', name, origin, clone);
  copyContents({ ...branch, omitted: [] }, clone, root);
  writeData(findPulledFile(place, branch), pulledBranchSchema, { commit: runGit(clone, 'rev-parse', 'HEAD'), tree: runGit(clone, 'rev-parse', 'HEAD^{tree}') });
  fs.rmSync(clone, { recursive: true });
  log(`pulled ${name}`);
};

export { copyContents, pullBranch };
