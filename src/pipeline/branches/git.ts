// Runs git, for the branches that keep the pipeline's data.
import { spawnSync } from 'node:child_process';

/** How a git command ended. */
interface GitResult {
  readonly isDone: boolean;
  readonly output: string;
  /** What git says went wrong. */
  readonly problem: string;
}

const tryGit = (folder: string, ...options: readonly string[]): GitResult => {
  const { status, stdout, stderr, error } = spawnSync('git', options, { cwd: folder, encoding: 'utf8' });
  if (error) throw new Error("git can't be started.", { cause: error });
  return { isDone: status === 0, output: stdout.trim(), problem: stderr.trim() };
};

/** Runs a command that has to work, and gives what it prints. */
const runGit = (folder: string, ...options: readonly string[]): string => {
  const { isDone, output, problem } = tryGit(folder, ...options);
  if (!isDone) throw new Error(`git ${options.join(' ')} failed: ${problem}`);
  return output;
};

export { runGit, tryGit };
