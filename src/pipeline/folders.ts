import path from 'node:path';
import type { PipelineContext } from './step.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');

/** The folders of the data. A trial can work in others than the site. */
const FOLDERS: Pick<PipelineContext, 'dataFolder' | 'stateFolder'> = {
  dataFolder: process.env.OUT_DIR ?? path.join(ROOT, 'public/data'),
  stateFolder: process.env.STATE_DIR ?? path.join(ROOT, 'state'),
};

export { FOLDERS, ROOT };
