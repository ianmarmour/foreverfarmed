import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ZoneBox } from '../../domain/zone.ts';
import { type NodeSite, nodeCatalogSchema } from '../../schema/gathering.ts';
import { SQUARE_YARDS } from '../client/terrain.ts';
import { readData, writeData } from '../files.ts';
import { type Attacker, attackersSchema } from '../nodes/attackers.ts';
import { createSite, createType } from '../nodes/samples.ts';
import { createMapIndex, createRoom } from '../testing/client-files.ts';
import { TEST_BOX } from '../testing/dungeon.ts';
import { createModel, createPlacements, createTerrain } from '../testing/client-models.ts';
import { saveClientTables } from '../testing/client-tables.ts';
import { useTestPipeline } from '../testing/server.ts';
import { createAttacker, createModelFloor } from '../testing/zone.ts';
import { pathLinesSchema, zonePathsSchema } from './paths-file.ts';
import { pathsStep } from './paths.ts';
import { readSavedPaths } from './saved-paths.ts';

const context = useTestPipeline();
const [ZONE, HERB, ORE] = [40, 1618, 1731];
const [MAP, INDEX, GROUND, LIST, MINE, ROOM, FAR_MINE] = [1, 4200, 2, 3, 4, 5, 6];
/** One block of terrain, which is 8 by 8 squares of a bit more than 4 yards. */
const [CORNER, SIZE] = [100, 33.3];
const BOX: ZoneBox = [CORNER - SIZE, CORNER - SIZE, CORNER, CORNER];
const HERBS = [createSite(80, 20, [HERB]), createSite(80, 80, [HERB])];
/** One vein is on the ground, and the other one is deep in a mine under it. */
const ORES = [createSite(6, 94, [ORE], 0), createSite(94, 94, [ORE], -12)];

const findPathsFile = (name: string): string => path.join(context.dataFolder, 'paths', `${name}.json`);

const saveNodes = (sites: readonly NodeSite[], attackers: readonly Attacker[] = []): void => {
  const types = new Map([[HERB, createType()], [ORE, createType({ name: 'Copper Vein', profession: 'mining' })]]);
  const zone = { mapId: MAP, box: BOX, sites: [...sites], shareUp: new Map(), pools: null };
  writeData(path.join(context.dataFolder, 'nodes.json'), nodeCatalogSchema, { types, zones: new Map([[ZONE, zone]]) });
  writeData(path.join(context.stateFolder, 'terrain/hostile.json'), attackersSchema, new Map([[ZONE, [...attackers]]]));
};

/** Saves a block of ground with a hole in its corner, and a mine that goes down from there. */
const saveClient = (): void => {
  const build = saveClientTables(context, { Map: `ID,WdtFileDataID\n${MAP},${INDEX}` });
  const folder = path.join(context.stateFolder, 'client', build);
  const floors = [createModelFloor([0, 0, 2, 2], -3), createModelFloor([0, 2, 8, 4], -6), createModelFloor([0, 4, 8, 6], -9), createModelFloor([0, 6, 8, 8], -12)];
  const triangles = floors.flatMap((floor) => [[...floor.subarray(0, 9)], [...floor.subarray(9)]]);
  const files = {
    [INDEX]: createMapIndex([{ column: 31, row: 31, terrainId: GROUND, placementsId: LIST }]),
    [GROUND]: createTerrain([CORNER, CORNER, 0], [[0x3c, 'short', 0b1]]),
    [LIST]: createPlacements([{ id: 1, fileId: MINE, x: CORNER, y: CORNER, reach: 40 }, { id: 2, fileId: FAR_MINE, x: 400, y: 400, reach: 40 }]),
    [MINE]: createModel(77, [{ fileId: ROOM, box: TEST_BOX }]),
    [ROOM]: createRoom(triangles),
  };
  fs.mkdirSync(folder, { recursive: true });
  for (const [fileId, contents] of Object.entries(files)) fs.writeFileSync(path.join(folder, `${fileId}.bin`), contents);
};

const runStep = async (): Promise<string | undefined> => {
  context.messages.length = 0;
  await pathsStep.run(context);
  return context.messages.at(-1);
};

beforeEach(() => {
  saveClient();
  saveNodes([...HERBS, ...ORES]);
});

describe('pathsStep', () => {
  it('writes the ways between herbs, and between ores through the mine', async () => {
    await runStep();
    const [herbs, ores] = [`${ZONE}`, `${ZONE}.ore`].map((name) => readData(findPathsFile(name), zonePathsSchema));
    expect([...(herbs?.legs[0] ?? [])].map(([index, legs]) => [index, legs.map(({ site }) => site)])).toEqual([[0, [1]], [1, [0]]]);
    expect(herbs?.legs[0]?.get(0)?.[0]?.rideYards).toBe(Math.round(5 * SQUARE_YARDS));
    expect([...(ores?.legs[0] ?? [])].map(([index, legs]) => [index, legs.map(({ site }) => site)])).toEqual([[2, [3]], [3, [2]]]);
    expect(ores?.legs[0]?.get(2)?.[0]?.rideYards).toBeGreaterThan(13 * SQUARE_YARDS);
    expect(readData(findPathsFile(`${ZONE}.shapes`), pathLinesSchema)).toHaveLength(2);
  });

  it('remembers every file that it read', async () => {
    await runStep();
    const names = [...readSavedPaths(context).inputs].map(([name, inputs]) => [name, inputs.map((input) => input.split('=')[0])]);
    expect(names).toEqual([['40', ['2.adt']], ['40.ore', ['2.adt', 'wdt-1.bin', '3.obj0', 'wmo-4.bin', 'wmo-5.bin']]]);
  });

  it('works paths out again only when something changed', async () => {
    expect([await runStep(), await runStep()]).toEqual(['2 zones worked out, 0 up to date', '0 zones worked out, 2 up to date']);
    saveNodes([...HERBS, ...ORES.slice(0, 1), createSite(94, 90, [ORE], -12)]);
    expect(await runStep()).toBe('1 zones worked out, 1 up to date');
    saveNodes([...HERBS, ...ORES.slice(0, 1), createSite(94, 90, [ORE], -12)], [createAttacker(50, 50)]);
    expect(await runStep()).toBe('2 zones worked out, 0 up to date');
  });

  it('works the ores out again when a new herb moves them down the list', async () => {
    await runStep();
    saveNodes([createSite(80, 50, [HERB]), ...HERBS, ...ORES]);
    expect(await runStep()).toBe('2 zones worked out, 0 up to date');
    expect([...readData(findPathsFile(`${ZONE}.ore`), zonePathsSchema).legs[0]?.keys() ?? []]).toEqual([3, 4]);
  });
});

describe('pathsStep when something is missing', () => {
  it('removes the paths of a zone without sites', async () => {
    await runStep();
    saveNodes(HERBS);
    expect(await runStep()).toBe('0 zones worked out, 1 up to date');
    expect([findPathsFile('40.ore'), findPathsFile('40.ore.shapes'), findPathsFile('40')].map((file) => fs.existsSync(file))).toEqual([false, false, true]);
    expect([...readSavedPaths(context).keys.keys()]).toEqual(['40']);
  });

  it('goes on when the files of a zone cannot be read', async () => {
    fs.rmSync(path.join(context.stateFolder, 'client/1.60.1.9', `${MINE}.bin`));
    expect(await runStep()).toBe('1 zones worked out, 0 up to date');
    expect(context.messages.join('\n')).toContain('The paths of zone 40.ore stay as they were');
  });
});
