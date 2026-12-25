// Saves the pipeline's files in their branches.
import fs from 'node:fs';
import path from 'node:path';
import { readOptionalData, writeData } from '../files.ts';
import { runGit, tryGit } from './git.ts';
import { copyContents } from './pull.ts';
import { type BranchPlace, type PulledBranch, type SavedBranch, findPulledFile, findWorkFolder, pulledBranchSchema } from './saved-branches.ts';

const AUTHOR = ['-c', 'user.name=Forever Farmed', '-c', 'user.email=foreverfarmed@users.noreply.github.com'];

/** Makes a commit without a parent, so that the branch never grows. */
const commitFiles = (branch: SavedBranch, { root }: BranchPlace, folder: string): PulledBranch => {
  fs.mkdirSync(folder, { recursive: true });
  copyContents(branch, root, folder);
  runGit(folder, 'init', '--quiet', '--initial-branch', branch.name);
  runGit(folder, 'add', '--all');
  runGit(folder, ...AUTHOR, 'commit', '--quiet', '--allow-empty', '--message', `${branch.name} ${new Date().toISOString()}`);
  return { commit: runGit(folder, 'rev-parse', 'HEAD'), tree: runGit(folder, 'rev-parse', 'HEAD^{tree}') };
};

/** Pushes a branch when its files changed. A commit that someone else pushed since the pull stays. */
const pushBranch = (branch: SavedBranch, place: BranchPlace): void => {
  const { root, log } = place;
  const { name } = branch;
  const folder = path.join(findWorkFolder(place), `${name}-out`);
  fs.rmSync(folder, { recursive: true, force: true });
  const made = commitFiles(branch, place, folder);
  const pulled = readOptionalData(findPulledFile(place, branch), pulledBranchSchema);
  if (made.tree === pulled?.tree) {
    log(`${name} is unchanged`);
  } else {
    const lease = `--force-with-lease=refs/heads/${name}:${pulled?.commit ?? ''}`;
    const { isDone, problem } = tryGit(folder, 'push', '--quiet', lease, runGit(root, 'remote', 'get-url', 'origin'), `HEAD:refs/heads/${name}`);
    if (!isDone && !/stale info|rejected/.test(problem)) throw new Error(`The ${name} branch can't be pushed: ${problem}`);
    if (isDone) writeData(findPulledFile(place, branch), pulledBranchSchema, made);
    log(isDone ? `pushed ${name}` : `the ${name} branch has a newer commit, which stays`);
  }
  fs.rmSync(folder, { recursive: true });
};

export { pushBranch };
