// Works out the run that most groups do of each dungeon: the quickest one through its bosses, with only the packs that are in
// the way, and with the quests and optional bosses that are close. A dungeon whose spawns are known gets a map with the
// route, `dungeon-maps/<map>.json`. Which bosses groups go for, and how much else they kill, is what Wowhead recorded.
//
// This takes minutes, so a dungeon is worked out again only when something changes that its route depends on.
import fs from 'node:fs';
import path from 'node:path';
import { lootVersionSchema } from '../../schema/catalog.ts';
import { dungeonMapSchema } from '../../schema/dungeon-map.ts';
import { dungeonLootSchema, dungeonRunsSchema, dungeonsSchema } from '../../schema/dungeon.ts';
import { lootPoolsSchema, mobsSchema } from '../../schema/mob.ts';
import { countTo } from '../batch.ts';
import { type ClientFiles, isUnchanged, openClientFiles, trackClientFiles } from '../client/client-files.ts';
import { dungeonSpawnsSchema } from '../dungeons/spawn-file.ts';
import { attempt } from '../fallback.ts';
import { readData, readOptionalData, writeData } from '../files.ts';
import { readClassicWorld } from '../sources/classic.ts';
import { parseDungeonGuide, parseDungeonQuests, readDungeonNames, readDungeonText } from '../sources/dungeon-guide.ts';
import { readWowheadRecords } from '../sources/wowhead.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { readBossOrder } from './boss-order.ts';
import { type DungeonDescription, type RouteSources, describeDungeon } from './description.ts';
import { ENTRANCES } from './known-places.ts';
import { findPlanBox } from './layout.ts';
import { createDungeonMap, mapRoute } from './map-file.ts';
import { writeImages } from './map-images.ts';
import { reportRoute } from './report.ts';
import { findRoute } from './route.ts';
import { combineLoot, estimateRun } from './run-files.ts';
import { type SavedRoute, createRouteKey, readSavedRoutes, saveRoute } from './saved-routes.ts';
import { readSolids } from './solids.ts';

/** Minutes after which no other route is started. The next refresh goes on from there. */
const DEFAULT_MINUTES = 8;

/** Creates the name of a dungeon's files, such as `scarlet-monastery-library`. */
const createMapName = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const findMapFolder = ({ dataFolder }: PipelineContext): string => path.join(dataFolder, 'dungeon-maps');

const readRouteSources = (context: PipelineContext): RouteSources => {
  const { dataFolder, stateFolder } = context;
  const mobs = new Map(readData(path.join(dataFolder, 'loot/mobs.json'), mobsSchema).map((mob) => [mob.id, mob]));
  const names = readDungeonNames(context);
  return {
    dungeons: readData(path.join(dataFolder, 'dungeons.json'), dungeonsSchema),
    spawns: readData(path.join(stateFolder, 'dungeons/spawns.json'), dungeonSpawnsSchema),
    corpses: new Map([...readWowheadRecords().npcs].flatMap(([mobId, { loot }]) => (loot ? [[mobId, loot.total] as const] : []))),
    mobs,
    world: readClassicWorld(),
    findMobName: (mobId) => mobs.get(mobId)?.name ?? names.get(mobId) ?? '',
    readGuide: (place) => {
      const text = readDungeonText(place, context);
      return { ...parseDungeonGuide(text, () => null), quests: parseDungeonQuests(text) };
    },
  };
};

/** Works out a dungeon's route, and writes its map. Returns what the route was worked out from. */
const updateRoute = async (description: DungeonDescription, client: ClientFiles, sources: RouteSources, context: PipelineContext): Promise<readonly string[]> => {
  const startedAt = performance.now();
  const { name, mapId, plan } = description;
  const [folder, mapName] = [findMapFolder(context), createMapName(name)];
  const tracked = trackClientFiles(client);
  const bossOrder = await readBossOrder(tracked.client, description, (mobId) => sources.mobs.get(mobId)?.name ?? '');
  const route = findRoute(plan, bossOrder, await readSolids(tracked.client, mapId, findPlanBox(plan)));
  const mapped = mapRoute(route);
  const images = await writeImages(tracked.client, mapped, { folder, mapName, mapId });
  const map = createDungeonMap(description, mapped, mapName);
  writeData(path.join(folder, `${mapName}.json`), dungeonMapSchema, map);
  reportRoute({ description, mapped, map, images, seconds: (performance.now() - startedAt) / 1000 }, sources.findMobName, context);
  return tracked.listInputs();
};

/** Whether a route is still right. After a new version of the game, the files that it was worked out from are compared. */
const isCurrent = async (name: string, saved: SavedRoute | undefined, key: string, client: ClientFiles, context: PipelineContext): Promise<boolean> => {
  if (saved?.key !== key || !fs.existsSync(path.join(findMapFolder(context), `${createMapName(name)}.json`))) return false;
  if (saved.build === client.build) return true;
  return attempt(context, { task: () => isUnchanged(client, saved.inputs), consequence: `${name} is worked out again`, fallback: false });
};

/** Works out the routes that aren't current any more, until the time is up. */
const updateRoutes = async (sources: RouteSources, context: PipelineContext): Promise<void> => {
  const { log } = context;
  const client = openClientFiles(context);
  const endsAt = performance.now() + (Number(process.env.DUNGEON_MINUTES) || DEFAULT_MINUTES) * 60_000;
  const chosen = process.env.DUNGEONS?.split(',');
  const savedRoutes = readSavedRoutes(context);
  let [updatedCount, waitingCount] = [0, 0];
  for (const name of Object.keys(sources.spawns.runs)) {
    const entrance = ENTRANCES.get(name);
    if (!entrance || (chosen && !chosen.includes(name))) continue;
    const description = describeDungeon(name, entrance, sources);
    const [key, saved] = [createRouteKey(description), savedRoutes[name]];
    if (saved && (await isCurrent(name, saved, key, client, context))) {
      saveRoute(name, { ...saved, build: client.build }, context);
    } else if (performance.now() > endsAt) {
      waitingCount += 1;
    } else {
      const inputs = await attempt(context, { task: () => updateRoute(description, client, sources, context), consequence: `${name} stays as it was`, fallback: null });
      if (!inputs) continue;
      saveRoute(name, { build: client.build, key, inputs }, context);
      updatedCount += 1;
    }
  }
  log(`${updatedCount} dungeons worked out${waitingCount > 0 ? `, ${waitingCount} left for the next refresh` : ''}`);
};

/** Writes the usual run of every dungeon, and everything that it gives. */
const writeRunFiles = (sources: RouteSources, context: PipelineContext): void => {
  const { dataFolder } = context;
  const poolFiles = readData(path.join(dataFolder, 'loot/version.json'), lootVersionSchema).pools;
  const pools = new Map(countTo(poolFiles).flatMap((file) => [...readData(path.join(dataFolder, `loot/pool/${file}.json`), lootPoolsSchema)]));
  const runs = Object.entries(sources.dungeons).map(([name, dungeon]) => {
    const map = readOptionalData(path.join(findMapFolder(context), `${createMapName(name)}.json`), dungeonMapSchema);
    return { name, dungeon, run: map?.run ?? estimateRun(dungeon, sources) };
  });
  writeData(path.join(dataFolder, 'dungeon-runs.json'), dungeonRunsSchema, Object.fromEntries(runs.map(({ name, run }) => [name, run])));
  writeData(path.join(dataFolder, 'dungeon-pools.json'), dungeonLootSchema, Object.fromEntries(runs.map(({ name, dungeon, run }) => [name, combineLoot(dungeon, run, pools)])));
};

const dungeonRoutesStep: PipelineStep = {
  name: 'dungeon-routes',
  run: async (context) => {
    const sources = readRouteSources(context);
    await updateRoutes(sources, context);
    writeRunFiles(sources, context);
  },
};

export { dungeonRoutesStep };
