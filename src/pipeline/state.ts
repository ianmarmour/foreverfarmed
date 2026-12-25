// Keeps what the pipeline needs between runs in two branches of the repository. `npm run state:pull` copies their files into
// place, and `npm run state:push` saves the files that changed.
import { pullBranch } from './branches/pull.ts';
import { pushBranch } from './branches/push.ts';
import { type BranchPlace, SAVED_BRANCHES } from './branches/saved-branches.ts';
import { ROOT } from './folders.ts';

const place: BranchPlace = { root: ROOT, log: (message) => console.log(`[state] ${message}`) };
const command = process.argv[2];
if (command !== 'pull' && command !== 'push') throw new Error('Use `npm run state:pull` or `npm run state:push`.');
for (const branch of SAVED_BRANCHES) (command === 'pull' ? pullBranch : pushBranch)(branch, place);
