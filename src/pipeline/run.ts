// Refreshes the site's data. `npm run pipeline` runs every step in order, and `npm run pipeline -- nodes routes` runs two.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { auctionsStep } from './auctions/auctions.ts';
import { dungeonRoutesStep } from './dungeon-routes/dungeon-routes.ts';
import { dungeonsStep } from './dungeons/dungeons.ts';
import { OUT, STATE } from './lib/util.ts';
import { lootStep } from './loot/loot.ts';
import { nodesStep } from './nodes/nodes.ts';
import { pathsStep } from './paths/paths.ts';
import { iconsStep } from './pictures/icons.ts';
import { mapsStep } from './pictures/maps.ts';
import { minimapStep } from './pictures/minimap.ts';
import type { PipelineStep, StepName } from './step.ts';
import { tipsStep } from './tooltips/tips.ts';

/** A step that is still a script of its own. */
const createScriptStep = (name: StepName, script: string): PipelineStep => ({
  name,
  run: async () => {
    const child = spawn(process.execPath, ['--use-env-proxy', path.join(import.meta.dirname, script)], { stdio: 'inherit' });
    const [exitCode] = await once(child, 'exit');
    if (exitCode !== 0) throw new Error(`${script} ended with exit code ${exitCode}.`);
  },
});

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
  createScriptStep('routes', 'routes.ts'),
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
    await run({ dataFolder: OUT, stateFolder: STATE, log });
    log(`done in ${((performance.now() - startedAt) / 1000).toFixed(1)} s`);
  }
};

await runPipeline(process.argv.slice(2));
