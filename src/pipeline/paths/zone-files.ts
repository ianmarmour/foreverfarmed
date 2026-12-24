// The game's files that the paths of a zone are worked out from.
import { type ZoneBox, findWorldPlace } from '../../domain/zone.ts';
import type { ClientFiles } from '../client/client-files.ts';
import { type PlacedModel, readModel, readPlacedModels } from '../client/models.ts';
import { readSolidModels } from '../client/solid-models.ts';
import { readTerrain } from '../client/terrain.ts';
import { type Tile, findTileArea, isOverlapping, readTiles } from '../client/tiles.ts';
import type { IndexedSite } from './legs.ts';
import { findModelFloors } from './model-floors.ts';
import { type ZoneFloors, createZoneFloors } from './zone-floors.ts';
import { createZoneGrid } from './zone-grid.ts';

/** One kind of node in one zone. */
interface ZoneSites {
  readonly mapId: number;
  readonly box: ZoneBox;
  readonly sites: readonly IndexedSite[];
  /** Whether the paths go into caves, mines, and buildings. */
  readonly hasModels: boolean;
}

/** A model that is this close to a site is read for its floors, in yards. */
const MODEL_REACH = 30;

/** Lists the terrain tiles that a zone's map reaches over. */
const readZoneTiles = async (client: ClientFiles, { mapId, box: [south, east, north, west] }: ZoneSites): Promise<readonly Tile[]> =>
  readTiles(await client.readFile(client.findMapIndex(mapId))).filter((tile) => isOverlapping(findTileArea(tile), { south, east, north, west }));

/** Lists the models that a site is in or next to. */
const readNearModels = async (client: ClientFiles, { box, sites }: ZoneSites, tiles: readonly Tile[]): Promise<readonly PlacedModel[]> => {
  const models = new Map<number, PlacedModel>();
  for (const { placementsId } of tiles) {
    if (placementsId === 0) continue;
    for (const model of readPlacedModels(await client.readFile(placementsId))) if (!models.has(model.id)) models.set(model.id, model);
  }
  const places = sites.map(({ site }) => findWorldPlace(box, site));
  const isNear = ({ box: { south, east, north, west } }: PlacedModel): boolean =>
    places.some((place) => place.north > south - MODEL_REACH && place.north < north + MODEL_REACH && place.west > east - MODEL_REACH && place.west < west + MODEL_REACH);
  return [...models.values()].filter(isNear);
};

/** Lists every file that a zone's paths are worked out from, with a hash of its contents, such as `775971.adt=1f0c9a72d3b45e68`. */
const listZoneInputs = async (client: ClientFiles, zone: ZoneSites, tiles: readonly Tile[]): Promise<readonly string[]> => {
  const inputs: string[] = [];
  const addFile = async (fileId: number, name: string): Promise<void> => {
    if (fileId > 0) inputs.push(`${name}=${await client.hashFile(fileId)}`);
  };
  for (const { terrainId } of tiles) await addFile(terrainId, `${terrainId}.adt`);
  if (!zone.hasModels) return inputs;
  await addFile(client.findMapIndex(zone.mapId), `wdt-${zone.mapId}.bin`);
  for (const { placementsId } of tiles) await addFile(placementsId, `${placementsId}.obj0`);
  const modelIds = new Set((await readNearModels(client, zone, tiles)).map(({ fileId }) => fileId));
  for (const modelId of [...modelIds].toSorted((first, second) => first - second)) {
    await addFile(modelId, `wmo-${modelId}.bin`);
    for (const roomId of readModel(await client.readFile(modelId)).roomFileIds) await addFile(roomId, `wmo-${roomId}.bin`);
  }
  return inputs;
};

/** Reads everything in a zone that a rider can stand on. */
const readZoneFloors = async (client: ClientFiles, zone: ZoneSites, tiles: readonly Tile[]): Promise<ZoneFloors> => {
  const blocks = [];
  for (const { terrainId } of tiles) if (terrainId > 0) blocks.push(...readTerrain(await client.readFile(terrainId)));
  const grid = createZoneGrid(zone.box, blocks);
  if (!zone.hasModels) return createZoneFloors(grid);
  return createZoneFloors(grid, findModelFloors(grid, await readSolidModels(client, await readNearModels(client, zone, tiles))));
};

export { listZoneInputs, readZoneFloors, readZoneTiles };
export type { ZoneSites };
