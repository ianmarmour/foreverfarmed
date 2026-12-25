// The two branches of the repository that keep what the pipeline needs between runs, so that each hourly run can start from a
// fresh clone. Each holds a single commit, which the next push replaces.
import path from 'node:path';
import { z } from 'zod';

/** A branch that holds files of the pipeline in place of code. */
interface SavedBranch {
  readonly name: 'state' | 'cache';
  /** The files and folders that it holds, from the root of the repository. */
  readonly contents: readonly string[];
  /** What it leaves out of those folders. */
  readonly omitted: readonly string[];
}

/** Where the files are, and where the branches come from. */
interface BranchPlace {
  /** The root of the repository. */
  readonly root: string;
  readonly log: (message: string) => void;
}

/** What a run started from, so that the push can tell whether anything changed. */
interface PulledBranch {
  readonly commit: string;
  readonly tree: string;
}

const CACHED_STATE = ['state/src', 'state/icons', 'state/maps', 'state/tips', 'state/terrain', 'state/dungeons'];

const SAVED_BRANCHES: readonly SavedBranch[] = [
  // Changes with every run: the auction snapshots, the last two days of prices, and the answers of Blizzard's API. It has the
  // latest auction house files too, so that the whole site can be built from the branches without asking Blizzard.
  { name: 'state', contents: ['state', 'public/data/h', 'public/data/meta.json'], omitted: [...CACHED_STATE, 'state/client'] },
  // Changes now and then: the downloaded sources, and everything that takes long to work out.
  {
    name: 'cache',
    contents: [
      ...CACHED_STATE,
      'public/data/loot',
      'public/data/icons',
      'public/data/icons.json',
      'public/data/tips',
      'public/data/maps',
      'public/data/maps.json',
      'public/data/paths',
      'public/data/minimap',
      'public/data/routes',
      'public/data/dungeon-maps',
    ],
    omitted: ['state/src/att', 'state/maps/raw'],
  },
];

/** `.branches/<name>.json`. */
const pulledBranchSchema: z.ZodType<PulledBranch> = z.strictObject({ commit: z.string(), tree: z.string() });

const findWorkFolder = ({ root }: BranchPlace): string => path.join(root, '.branches');

const findPulledFile = (place: BranchPlace, { name }: SavedBranch): string => path.join(findWorkFolder(place), `${name}.json`);

export { SAVED_BRANCHES, findPulledFile, findWorkFolder, pulledBranchSchema };
export type { BranchPlace, PulledBranch, SavedBranch };
