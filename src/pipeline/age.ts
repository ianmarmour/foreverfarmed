// How many minutes ago the auction house data was last refreshed (public/data/meta.json, as `npm run state:pull`
// restored it), so the Claude artifact publisher can tell whether the GitHub workflow is keeping it fresh.
//   node src/pipeline/age.ts    prints whole minutes, or 99999 when there is no data
import path from 'node:path';
import type { Meta } from '../shared/types.d.ts';
import { OUT, readJson } from './lib/util.ts';

const meta = readJson<Meta | null>(path.join(OUT, 'meta.json'), null);
console.log(meta?.generated ? Math.max(0, Math.round((Date.now() / 1000 - meta.generated) / 60)) : 99999);
