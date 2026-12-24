// Draws the zone maps, `maps/<picture>.webp` and a full size `-hd.webp`, and lists them in `maps.json`. The game client's
// tables say which tiles make up a map, and which zones it shows. A map is drawn again only when its tiles change.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { type ZoneMap, lootVersionSchema, zoneMapsSchema } from '../../schema/catalog.ts';
import { attempt } from '../fallback.ts';
import { readData, readOptionalData, writeData } from '../files.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { type MapPlan, drawMap, planMaps } from './map-plan.ts';
import { type MapTables, readMapTables } from './map-tables.ts';

/** `state/maps/done.json`: the tiles that each map was drawn from, by picture ID. */
const drawnSchema = z.record(z.string(), z.string());

/** A map of one zone or city. */
const ZONE_TYPE = 3;
/** Forever's own maps, apart from the ones of later expansions. */
const MAP_SYSTEM = 0;

/** The map of each zone. A zone on several maps is on the first. */
const findZoneMaps = ({ maps, assignments }: MapTables): ReadonlyMap<number, ZoneMap> => {
  const nameOf = new Map(maps.filter(({ Type, System }) => Type === ZONE_TYPE && System === MAP_SYSTEM).map((map) => [map.ID, map.Name_lang]));
  const zones = assignments.flatMap(({ UiMapID, AreaID }): [number, ZoneMap][] => {
    const name = nameOf.get(UiMapID);
    return name === undefined || AreaID <= 0 ? [] : [[AreaID, { pictureId: UiMapID, name }]];
  });
  return new Map(zones.toReversed());
};

/** Where a map's small and full size pictures go. */
const findFiles = (dataFolder: string, pictureId: number | string): readonly [small: string, full: string] => [
  path.join(dataFolder, 'maps', `${pictureId}.webp`),
  path.join(dataFolder, 'maps', `${pictureId}-hd.webp`),
];

const hasFiles = (dataFolder: string, pictureId: number | string): boolean => findFiles(dataFolder, pictureId).every((file) => fs.existsSync(file));

/** Draws the maps whose tiles changed, and returns the tiles of every map that has a picture. */
const drawMaps = async (plans: readonly MapPlan[], context: PipelineContext): Promise<ReadonlyMap<string, string>> => {
  const { dataFolder, stateFolder, log } = context;
  const drawnFile = path.join(stateFolder, 'maps/done.json');
  const drawn = new Map(Object.entries(readOptionalData(drawnFile, drawnSchema) ?? {}));
  const changed = plans.filter(({ pictureId, tileKey }) => drawn.get(String(pictureId)) !== tileKey || !hasFiles(dataFolder, pictureId));
  fs.mkdirSync(path.join(dataFolder, 'maps'), { recursive: true });
  for (const plan of changed) {
    const task = async (): Promise<string | undefined> => {
      await drawMap(plan, findFiles(dataFolder, plan.pictureId), stateFolder);
      return plan.tileKey;
    };
    const tileKey = await attempt(context, { task, consequence: `Map ${plan.pictureId} stays as it was`, fallback: undefined });
    if (tileKey) drawn.set(String(plan.pictureId), tileKey);
  }
  const kept = [...drawn].filter(([pictureId]) => hasFiles(dataFolder, pictureId));
  writeData(drawnFile, drawnSchema, Object.fromEntries(kept));
  log(`${kept.length} zone maps, ${changed.length} of them new or changed`);
  return new Map(kept);
};

/** The number of the game client that the loot tables are for, without the name in front of it. */
const readBuild = (dataFolder: string): string => {
  const { build } = readData(path.join(dataFolder, 'loot/version.json'), lootVersionSchema);
  const [number] = /\d+(\.\d+)+$/.exec(build) ?? [];
  if (!number) throw new Error(`The build ${build} of the loot tables has no number.`);
  return number;
};

const updateMaps = async (context: PipelineContext): Promise<void> => {
  const tables = await readMapTables(readBuild(context.dataFolder), context);
  const zoneMaps = findZoneMaps(tables);
  const pictureIds = new Set([...zoneMaps.values()].map(({ pictureId }) => pictureId));
  const drawn = await drawMaps(planMaps(tables, pictureIds), context);
  const pictured = [...zoneMaps].filter(([, { pictureId }]) => drawn.has(String(pictureId)));
  writeData(path.join(context.dataFolder, 'maps.json'), zoneMapsSchema, new Map(pictured));
};

const mapsStep: PipelineStep = { name: 'maps', run: updateMaps };

export { findZoneMaps, mapsStep };
