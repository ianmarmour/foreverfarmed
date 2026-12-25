// The walls and floors of models that stand in the world.
import { runInBatches } from '../requests/batch.ts';
import type { ClientFiles } from './client-files.ts';
import { type PlacedModel, placeTriangles, readModel, readRoomTriangles } from './models.ts';

const READS_AT_ONCE = 6;

const joinTriangles = (parts: readonly Float32Array[]): Float32Array => {
  const joined = new Float32Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
};

const readModelTriangles = async (client: ClientFiles, fileId: number): Promise<Float32Array> => {
  const { roomFileIds } = readModel(await client.readFile(fileId));
  return joinTriangles(await runInBatches(roomFileIds, READS_AT_ONCE, async (roomId) => readRoomTriangles(await client.readFile(roomId))));
};

/** Reads the solid triangles of each model: nine numbers for each, which are its corners in world yards. */
const readSolidModels = async (client: ClientFiles, models: readonly PlacedModel[]): Promise<readonly Float32Array[]> => {
  const triangles = new Map<number, Float32Array>();
  for (const { fileId } of models) if (!triangles.has(fileId)) triangles.set(fileId, await readModelTriangles(client, fileId));
  return models.map((model) => placeTriangles(triangles.get(model.fileId) ?? new Float32Array(0), model));
};

export { readSolidModels };
