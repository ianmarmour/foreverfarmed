// Finds the best herb and ore loops of every zone ahead of time: `routes/index.json` with what the boards show, and
// `routes/<zone>.json` with the lines, which the site loads when a loop is opened. Those of ores are in `routes/ore`.
//
// This takes minutes, so loops are found again only when a site, a path or the rules change, and once a week for new prices.
import fs from 'node:fs';
import path from 'node:path';
import { zoneMapsSchema } from '../../schema/catalog.ts';
import { type NodeCatalog, type Profession, nodeCatalogSchema } from '../../schema/gathering.ts';
import { itemsSchema } from '../../schema/item.ts';
import { type LoopIndex, type LoopNode, type ZoneLoops, loopIndexSchema, loopPathsSchema } from '../../schema/loop.ts';
import { attempt } from '../fallback.ts';
import { readData, readOptionalData, writeData } from '../files.ts';
import { GATHERER } from '../paths/mob-cost.ts';
import { pathLinesSchema, zonePathsSchema } from '../paths/paths-file.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { createPriceFinder, readListings } from './reference-prices.ts';
import { type CreateLoopsKey, createKeyMaker, readSavedLoops, saveLoops } from './saved-loops.ts';
import { SIGHT } from './sight.ts';
import { FALLS, LAYER_SWAPS, SKILLS, SPEEDS, findZoneLoops } from './zone-loops.ts';

/** Where the files of a profession are. */
interface LoopKind {
  readonly profession: Profession;
  readonly folder: string;
  /** What the names of its paths files have after the zone. */
  readonly pathSuffix: string;
  /** What its keys have before the zone. */
  readonly prefix: string;
}

/** What all loops are found with. */
interface LoopSources {
  readonly catalog: NodeCatalog;
  readonly names: ReadonlyMap<number, string>;
  readonly findPrice: (itemId: number) => number;
  readonly createKey: CreateLoopsKey;
  /** The only zones to look at, or null for all of them. */
  readonly chosenIds: ReadonlySet<number> | null;
  /** When to stop starting other zones, on the clock of `performance.now()`. */
  readonly endsAt: number;
}

/** A zone with its files. */
interface LoopTask {
  readonly zoneId: number;
  readonly name: string;
  readonly pathsFile: string;
  readonly linesFile: string;
  readonly loopsFile: string;
}

const KINDS: readonly LoopKind[] = [
  { profession: 'herbalism', folder: 'routes', pathSuffix: '', prefix: '' },
  { profession: 'mining', folder: 'routes/ore', pathSuffix: '.ore', prefix: 'ore ' },
];
/** Minutes after which no other zone is started. The next refresh goes on from there. */
const DEFAULT_MINUTES = 12;
/** Prices are looked at again after this many seconds. */
const WEEK = 7 * 24 * 60 * 60;

const readSources = (context: PipelineContext): LoopSources => {
  const findFile = (name: string): string => path.join(context.dataFolder, name);
  const catalog = readData(findFile('nodes.json'), nodeCatalogSchema);
  return {
    catalog,
    names: new Map([...readData(findFile('maps.json'), zoneMapsSchema)].map(([zoneId, { name }]) => [zoneId, name])),
    findPrice: createPriceFinder(readListings(context), readData(findFile('loot/items.json'), itemsSchema)),
    createKey: createKeyMaker(catalog),
    chosenIds: process.env.ROUTES_ZONES ? new Set(process.env.ROUTES_ZONES.split(',').map(Number)) : null,
    endsAt: performance.now() + (Number(process.env.ROUTES_MINUTES) || DEFAULT_MINUTES) * 60_000,
  };
};

/** Lists the zones that have a name and paths. */
const listTasks = ({ dataFolder }: PipelineContext, { catalog, names }: LoopSources, { folder, pathSuffix }: LoopKind): readonly LoopTask[] =>
  [...catalog.zones.keys()].flatMap((zoneId) => {
    const [pathsFile, linesFile] = ['', '.shapes'].map((end) => path.join(dataFolder, 'paths', `${zoneId}${pathSuffix}${end}.json`));
    const name = names.get(zoneId);
    if (!name || !pathsFile || !linesFile || !fs.existsSync(pathsFile) || !fs.existsSync(linesFile)) return [];
    return [{ zoneId, name, pathsFile, linesFile, loopsFile: path.join(dataFolder, folder, `${zoneId}.json`) }];
  });

/** Lists the kinds of node on some loops, with what the site works an hour out from. */
const listLoopNodes = ({ types }: NodeCatalog, zones: ReadonlyMap<number, ZoneLoops>): ReadonlyMap<number, LoopNode> => {
  const nodeIds = new Set([...zones.values()].flatMap(({ loops }) => loops.flatMap(({ pools }) => pools.map(({ nodeId }) => nodeId))));
  return new Map(
    [...nodeIds].flatMap((nodeId) => {
      const type = types.get(nodeId);
      return type ? [[nodeId, { yields: type.yields, respawnSeconds: type.respawnSeconds, gathers: type.gathers }] as const] : [];
    }),
  );
};

/** Finds the loops of one zone, and writes their lines. */
const updateZone = (context: PipelineContext, { catalog, findPrice }: LoopSources, { profession, prefix }: LoopKind, task: LoopTask): ZoneLoops | null => {
  const { zoneId, name, pathsFile, linesFile, loopsFile } = task;
  const zone = catalog.zones.get(zoneId);
  if (!zone) return null;
  const startedAt = performance.now();
  const facts = { zone, types: catalog.types, paths: readData(pathsFile, zonePathsSchema), lines: readData(linesFile, pathLinesSchema), findPrice };
  const { combos, loops, paths } = findZoneLoops(facts, profession);
  writeData(loopsFile, loopPathsSchema, [...paths]);
  context.log(`${prefix}zone ${zoneId} ${name}: ${loops.length} loops for ${combos.length} settings, ${((performance.now() - startedAt) / 1000).toFixed(1)} s`);
  return { name, combos, loops };
};

/** Brings the loops of a profession up to date. */
const updateLoops = async (context: PipelineContext, sources: LoopSources, kind: LoopKind): Promise<void> => {
  const { catalog, chosenIds, createKey, endsAt } = sources;
  const { profession, folder, prefix } = kind;
  const indexFile = path.join(context.dataFolder, folder, 'index.json');
  /** Loops for another range of sight are of no use any more. */
  const readIndex = (): LoopIndex | null => [readOptionalData(indexFile, loopIndexSchema)].find((index) => index?.sight === SIGHT) ?? null;
  const [before, now, savedKeys] = [readIndex(), Math.floor(Date.now() / 1000), readSavedLoops(context)];
  const built = before && now - before.built <= WEEK ? before.built : now;
  const zones = new Map<number, ZoneLoops>();
  const keys = new Map<string, string>();
  let waitingCount = 0;
  for (const task of listTasks(context, sources, kind).filter(({ zoneId }) => chosenIds?.has(zoneId) ?? true)) {
    const [known, key] = [fs.existsSync(task.loopsFile) ? before?.zones.get(task.zoneId) : undefined, createKey(task.zoneId, profession, task.pathsFile)];
    const isCurrent = known !== undefined && built === before?.built && savedKeys[`${prefix}${task.zoneId}`] === key;
    const isWaiting = !isCurrent && performance.now() > endsAt;
    if (isWaiting) waitingCount += 1;
    const update = isCurrent || isWaiting ? null : await attempt(context, { task: () => Promise.resolve(updateZone(context, sources, kind, task)), consequence: `The ${prefix}loops of ${task.name} stay as they were`, fallback: null });
    if (update) keys.set(`${prefix}${task.zoneId}`, key);
    const loops = update ?? known;
    if (loops) zones.set(task.zoneId, loops);
  }
  /** Another process may have found the loops of the other zones in the meantime. */
  const all = new Map([...(chosenIds ? (readIndex()?.zones ?? []) : []), ...zones]);
  const settings = { sight: SIGHT, layerSwaps: LAYER_SWAPS, speeds: SPEEDS, falls: FALLS, skills: SKILLS[profession], damagePerSecond: GATHERER.damagePerSecond };
  writeData(indexFile, loopIndexSchema, { built, ...settings, types: listLoopNodes(catalog, all), zones: all });
  saveLoops(keys, context);
  context.log(`${prefix}${keys.size} zones worked out, ${all.size} in all${waitingCount > 0 ? `, ${waitingCount} left for the next refresh` : ''}`);
};

const loopsStep: PipelineStep = {
  name: 'routes',
  run: async (context) => {
    const sources = readSources(context);
    for (const kind of KINDS) await updateLoops(context, sources, kind);
  },
};

export { loopsStep };
