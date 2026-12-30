// The database of AllTheThings for WoW Forever, which its authors write by hand: the creatures that only WoW Forever has and
// where they are, who drops each item, what quests ask for, and the items that were never put into the game. https://github.com/ATTWoWAddon/AllTheThings
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { attempt } from '../../fallback.ts';
import { readOptionalData, writeData } from '../../files.ts';
import type { PipelineContext } from '../../step.ts';
import { type GameVersion, applyDirectives } from './directives.ts';
import { type CreatureEntry, type Findings, SCAN_VERSION, findingsSchema, savedFindingsSchema } from './findings.ts';
import { type FindingSink, scanFile } from './scanner.ts';
import { findSingleTargets } from './single-targets.ts';

/** A creature while its entries are being read. */
interface CreatureDraft {
  name: string | null;
  readonly maps: Map<number, number>;
  instance: string | null;
}

const REPOSITORY = 'https://github.com/ATTWoWAddon/AllTheThings.git';
/** The part of the repository that is about WoW Forever, about 30 MB. */
const FOLDERS = ['/.contrib/.db/shared/', '/.contrib/.db/forever/', '!/.contrib/.db/forever/.config/', '/.contrib/.db/forever/.config/forever.config'];
/** The settings of AllTheThings' own build for WoW Forever, as of December 2026. */
const USUAL_VERSION: GameVersion = {
  phase: 'FOREVER',
  patch: [1, 60, 1, 71346],
  tags: new Set(['ANYCLASSIC', 'FOREVER', 'CAMELOT', 'CLASSIC', 'CRIEVE', 'EXPLORATION', 'OBJECTIVES', 'NOSIMPLIFY']),
};
const MAP_NAME = /^\s*MAP\.([A-Z0-9_]+(?:\.[A-Z0-9_]+)?)\s*=\s*(\d+)/gm;
const BYTE_ORDER_MARK = /^\uFEFF/;

const execute = promisify(execFile);

/** Downloads what changed in the repository, and gives the version that is there now. */
const updateCheckout = async (folder: string): Promise<string> => {
  const runGit = async (...words: readonly string[]): Promise<string> => (await execute('git', ['-C', folder, ...words])).stdout.trim();
  if (fs.existsSync(path.join(folder, '.git'))) {
    await runGit('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', 'HEAD');
    await runGit('reset', '-q', '--hard', 'FETCH_HEAD');
  } else {
    fs.rmSync(folder, { recursive: true, force: true });
    await execute('git', ['clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', REPOSITORY, folder]);
  }
  await runGit('sparse-checkout', 'set', '--no-cone', ...FOLDERS);
  return runGit('rev-parse', 'HEAD');
};

const configSchema = z.object({ DataPhase: z.string(), DataPatch: z.array(z.number()), PreProcessorTags: z.array(z.string()) });

/** Reads the build settings, which are JSON with a comma after the last entry of a list. */
const readVersion = (file: string): GameVersion => {
  const { DataPhase, DataPatch, PreProcessorTags } = configSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8').replaceAll(/,(\s*[}\]])/g, '$1')));
  return { phase: DataPhase.toUpperCase(), patch: DataPatch, tags: new Set(PreProcessorTags.map((tag) => tag.toUpperCase())) };
};

/** Every data file in a folder. The files of a folder come before those in the folders inside it, each in the order of the alphabet. */
const listFiles = (folder: string): readonly string[] => {
  const entries = fs.readdirSync(folder, { withFileTypes: true }).toSorted((first, second) => first.name.toLowerCase().localeCompare(second.name.toLowerCase()));
  const files = entries.filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.lua')).map(({ name }) => path.join(folder, name));
  return [...files, ...entries.filter((entry) => entry.isDirectory()).flatMap(({ name }) => listFiles(path.join(folder, name)))];
};

const addToList = (lists: Map<number, number[]>, itemId: number, ids: readonly number[]): void => {
  if (ids.length > 0) lists.set(itemId, [...new Set([...(lists.get(itemId) ?? []), ...ids])]);
};

/** Collects what the files say. The first name and instance of a creature count. */
const createCollector = () => {
  const creatures = new Map<number, CreatureDraft>();
  const creatureDrops = new Map<number, number[]>();
  const objectDrops = new Map<number, number[]>();
  const neverMade = new Set<number>();
  const sink: FindingSink = {
    addCreature: ({ mobId, name, instance, placeMapIds, mapId }) => {
      const creature = creatures.get(mobId) ?? { name: null, maps: new Map(), instance: null };
      creatures.set(mobId, creature);
      creature.name ||= name;
      creature.instance ||= instance;
      for (const placeMapId of placeMapIds) creature.maps.set(placeMapId, (creature.maps.get(placeMapId) ?? 0) + 1);
      if (creature.maps.size === 0 && mapId) creature.maps.set(mapId, 0);
    },
    addItem: ({ itemId, isNeverMade, creatureIds, objectIds }) => {
      if (isNeverMade) {
        neverMade.add(itemId);
        return;
      }
      addToList(creatureDrops, itemId, creatureIds);
      addToList(objectDrops, itemId, objectIds);
    },
  };
  return { creatures, creatureDrops, objectDrops, neverMade, sink };
};

const scanCheckout = async (folder: string, commit: string, context: PipelineContext): Promise<Findings> => {
  const root = path.join(folder, '.contrib/.db');
  const config = path.join(root, 'forever/.config/forever.config');
  const version = await attempt(context, { task: () => Promise.resolve().then(() => readVersion(config)), consequence: 'AllTheThings is read with its usual settings', fallback: USUAL_VERSION });
  const readText = (file: string): string => applyDirectives(fs.readFileSync(file, 'utf8').replace(BYTE_ORDER_MARK, ''), version);
  const mapIds = new Map(listFiles(path.join(root, 'shared')).flatMap((file) => [...readText(file).matchAll(MAP_NAME)].map(([, name = '', id]) => [name, Number(id)] as const)));
  const files = listFiles(path.join(root, 'forever')).filter((file) => !file.includes('/.config/') && !file.includes('/.wago/')).map((file) => ({ file, text: readText(file) }));
  const { creatures, creatureDrops, objectDrops, neverMade, sink } = createCollector();
  for (const { file, text } of files) scanFile({ text, mapIds, isNeverMade: file.includes('/.nyi/') }, sink);
  const singleTargets = findSingleTargets(files.map(({ text }) => text));
  const unmade = new Set([...neverMade].filter((itemId) => !creatureDrops.has(itemId) && !objectDrops.has(itemId)));
  context.log(`AllTheThings ${commit.slice(0, 7)} is new: ${creatures.size} creatures and ${creatureDrops.size} items with drops`);
  return { creatures, creatureDrops, objectDrops, neverMade: unmade, singleTargets, fileCount: files.length, commit };
};

/** Reads the newest version of the database, or the last one when it can't be downloaded. */
const readAllTheThings = async (context: PipelineContext): Promise<Findings> => {
  const sources = path.join(context.stateFolder, 'src');
  const folder = path.join(sources, 'att');
  const file = path.join(sources, 'att.json');
  const commit = await attempt<string | null>(context, { task: () => updateCheckout(folder), consequence: 'AllTheThings stays as it was', fallback: null });
  const last = readOptionalData(file, savedFindingsSchema);
  if (last && (commit === null || last.commit === commit)) return last;
  if (commit === null) throw new Error('There is no copy of AllTheThings yet, and it can\'t be downloaded.');
  const findings = { ...(await scanCheckout(folder, commit, context)), version: SCAN_VERSION };
  writeData(file, findingsSchema, findings);
  // Read back, so that the order of the IDs is the same as in later runs.
  return findingsSchema.parse(findingsSchema.encode(findings));
};

export { readAllTheThings };
export type { CreatureEntry, Findings };
