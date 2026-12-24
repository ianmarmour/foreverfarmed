// Works out the travel between the herbs of each zone, `paths/<zone>.json`, and between its ores, `paths/<zone>.ore.json`,
// over the game's own terrain. Ore paths also go into caves and mines.
//
// This takes minutes, so paths are worked out again only when a file of the game, a site, or a mob close by changes.
import fs from 'node:fs';
import path from 'node:path';
import { type NodeCatalog, type Profession, nodeCatalogSchema } from '../../schema/gathering.ts';
import { type ClientFiles, openClientFiles } from '../client/client-files.ts';
import { attempt } from '../fallback.ts';
import { readData, writeData } from '../files.ts';
import { type Attacker, attackersSchema } from '../nodes/attackers.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { type IndexedSite, createZonePaths } from './legs.ts';
import { pathLinesSchema, zonePathsSchema } from './paths-file.ts';
import { createPathsKey, readSavedPaths, writeSavedPaths } from './saved-paths.ts';
import { type ZoneSites, listZoneInputs, readZoneFloors, readZoneTiles } from './zone-files.ts';

/** The paths of one kind of node in one zone. */
interface PathsTask {
  /** The name of the files, such as `40` or `40.ore`. */
  readonly name: string;
  readonly zone: ZoneSites;
  readonly attackers: readonly Attacker[];
}

/** What became of the paths of a zone. */
type Outcome = 'current' | 'updated' | 'waiting' | 'none';

/** Minutes after which no other zone is started. The next refresh goes on from there. */
const DEFAULT_MINUTES = 12;

const findPathsFiles = ({ dataFolder }: PipelineContext, name: string): readonly [paths: string, lines: string] => [
  path.join(dataFolder, 'paths', `${name}.json`),
  path.join(dataFolder, 'paths', `${name}.shapes.json`),
];

/** Lists the sites where a profession's nodes grow. Herbs are always on the ground, so their height doesn't matter. */
const listSites = ({ types, zones }: NodeCatalog, zoneId: number, profession: Profession): readonly IndexedSite[] =>
  (zones.get(zoneId)?.sites ?? []).flatMap((site, index) => {
    if (!site.nodeIds.some((nodeId) => types.get(nodeId)?.profession === profession)) return [];
    return [{ index, site: profession === 'herbalism' ? { ...site, height: null } : site }];
  });

const listTasks = (context: PipelineContext): readonly PathsTask[] => {
  const catalog = readData(path.join(context.dataFolder, 'nodes.json'), nodeCatalogSchema);
  const attackers = readData(path.join(context.stateFolder, 'terrain/hostile.json'), attackersSchema);
  const chosen = process.env.PATHS_ZONES?.split(',').map(Number);
  return [...catalog.zones]
    .filter(([zoneId]) => !chosen || chosen.includes(zoneId))
    .flatMap(([zoneId, { mapId, box }]) => {
      const createTask = (name: string, profession: Profession): PathsTask => ({
        name,
        zone: { mapId, box, sites: listSites(catalog, zoneId, profession), hasModels: profession === 'mining' },
        attackers: attackers.get(zoneId) ?? [],
      });
      return [createTask(`${zoneId}`, 'herbalism'), createTask(`${zoneId}.ore`, 'mining')];
    });
};

/** Creates a function that brings the paths of a zone up to date, unless the time is up. */
const createUpdate = (client: ClientFiles, context: PipelineContext, endsAt: number) => {
  const saved = readSavedPaths(context);
  const keys = new Map(saved.keys);
  /** What was read from another version of the game may have changed, so it isn't known any more. */
  const inputs = new Map(saved.build === client.build ? saved.inputs : []);
  const save = (): void => writeSavedPaths({ build: client.build, keys, inputs }, context);
  const update = async ({ name, zone, attackers }: PathsTask): Promise<Outcome> => {
    const [pathsFile, linesFile] = findPathsFiles(context, name);
    if (zone.sites.length === 0 || client.findMapIndex(zone.mapId) === 0) {
      for (const file of [pathsFile, linesFile]) fs.rmSync(file, { force: true });
      for (const known of [keys, inputs]) known.delete(name);
      return 'none';
    }
    const tiles = await readZoneTiles(client, zone);
    const createKey = (read: readonly string[]): string => createPathsKey({ zone, tiles, inputs: read, attackers });
    if (keys.has(name) && fs.existsSync(pathsFile) && fs.existsSync(linesFile)) {
      const read = inputs.get(name) ?? (await listZoneInputs(client, zone, tiles));
      inputs.set(name, read);
      if (keys.get(name) === createKey(read)) return 'current';
    }
    const startedAt = performance.now();
    if (startedAt > endsAt) return 'waiting';
    const read = await listZoneInputs(client, zone, tiles);
    const { paths, lines } = createZonePaths({ floors: await readZoneFloors(client, zone, tiles), sites: zone.sites, attackers });
    writeData(pathsFile, zonePathsSchema, paths);
    writeData(linesFile, pathLinesSchema, lines);
    keys.set(name, createKey(read));
    inputs.set(name, read);
    save();
    context.log(`zone ${name}: ${zone.sites.length} sites, ${tiles.length} tiles, ${((performance.now() - startedAt) / 1000).toFixed(1)} s`);
    return 'updated';
  };
  return { update, save };
};

const pathsStep: PipelineStep = {
  name: 'paths',
  run: async (context) => {
    const endsAt = performance.now() + (Number(process.env.PATHS_MINUTES) || DEFAULT_MINUTES) * 60_000;
    const { update, save } = createUpdate(openClientFiles(context), context, endsAt);
    const counts = new Map<Outcome, number>();
    for (const task of listTasks(context)) {
      const outcome = await attempt<Outcome>(context, { task: () => update(task), consequence: `The paths of zone ${task.name} stay as they were`, fallback: 'none' });
      counts.set(outcome, (counts.get(outcome) ?? 0) + 1);
    }
    save();
    const waitingCount = counts.get('waiting') ?? 0;
    context.log(`${counts.get('updated') ?? 0} zones worked out, ${counts.get('current') ?? 0} up to date${waitingCount > 0 ? `, ${waitingCount} left for the next refresh` : ''}`);
  },
};

export { pathsStep };
