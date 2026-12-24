// Refreshes the site's data. `npm run pipeline` runs every step in order, and `npm run pipeline -- nodes routes` runs two.
import path from 'node:path';
import { auctionsStep } from './auctions/auctions.ts';
import { dungeonRoutesStep } from './dungeon-routes/dungeon-routes.ts';
import { dungeonsStep } from './dungeons/dungeons.ts';
import { loopsStep } from './loops/loops.ts';
import { lootStep } from './loot/loot.ts';
import { nodesStep } from './nodes/nodes.ts';
import { pathsStep } from './paths/paths.ts';
import { iconsStep } from './pictures/icons.ts';
import { mapsStep } from './pictures/maps.ts';
import { minimapStep } from './pictures/minimap.ts';
import type { PipelineStep } from './step.ts';
import { tipsStep } from './tooltips/tips.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
/** Trials can work in other folders than the site. */
const FOLDERS = { dataFolder: process.env.OUT_DIR ?? path.join(ROOT, 'public/data'), stateFolder: process.env.STATE_DIR ?? path.join(ROOT, 'state') };

/** Each step can use what the ones before it wrote. */
const STEPS: readonly PipelineStep[] = [
  lootStep,
  auctionsStep,
  iconsStep,
  tipsStep,
  mapsStep,
  nodesStep,
  dungeonsStep,
  dungeonRoutesStep,
  pathsStep,
  minimapStep,
  loopsStep,
];

const findSteps = (names: readonly string[]): readonly PipelineStep[] => {
  const known = new Set<string>(STEPS.map(({ name }) => name));
  const unknown = names.filter((name) => !known.has(name));
  if (unknown.length > 0) throw new Error(`There is no step named ${unknown.join(' or ')}. The steps are ${[...known].join(', ')}.`);
  return names.length === 0 ? STEPS : STEPS.filter(({ name }) => names.includes(name));
};

const runPipeline = async (names: readonly string[]): Promise<void> => {
  for (const { name, run } of findSteps(names)) {
    const startedAt = performance.now();
    const log = (message: string): void => console.log(`[${name}] ${message}`);
    await run({ ...FOLDERS, log });
    log(`done in ${((performance.now() - startedAt) / 1000).toFixed(1)} s`);
  }
};

await runPipeline(process.argv.slice(2));
