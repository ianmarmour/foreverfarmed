import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDrop, createDungeon, createLootPool, createMob } from '../../../tst/samples.ts';
import { lootVersionSchema } from '../../schema/catalog.ts';
import { dungeonFloorsSchema, dungeonMapSchema } from '../../schema/dungeon-map.ts';
import { dungeonLootSchema, dungeonRunsSchema, dungeonsSchema } from '../../schema/dungeon.ts';
import { lootPoolsSchema, mobsSchema } from '../../schema/mob.ts';
import { dungeonSpawnsSchema } from '../dungeons/places/spawn-file.ts';
import { readData, writeData } from '../files.ts';
import { saveClientTables } from '../testing/client-tables.ts';
import { createRoom } from '../testing/client-files.ts';
import { createModel, createPlacements, createTexture } from '../testing/client-models.ts';
import { TEST_BOX, createSpawn } from '../testing/dungeon.ts';
import { useTestPipeline } from '../testing/server.ts';
import { dungeonRoutesStep } from './dungeon-routes.ts';
import { readSavedRoutes } from './saved-routes.ts';

vi.mock('../sources/classic.ts', async () => {
  const { createWorld } = await import('../testing/sources.ts');
  return { readClassicWorld: () => createWorld() };
});
vi.mock('../sources/wowhead.ts', () => ({ readWowheadRecords: () => ({ npcs: new Map([[1, { loot: { total: 500 } }]]), objects: new Map(), items: new Map() }) }));

const context = useTestPipeline();
const [NAME, UNMAPPED] = ['Ragefire Chasm', 'A New Dungeon'];
const [BOSS, GUARD] = [1, 2];
const [MAP, INDEX, MODEL, ROOM, PICTURE] = [389, 4200, 2, 3, 4];
const FLOOR_HEIGHT = -16;

const findDataFile = (name: string): string => path.join(context.dataFolder, name);

/** Saves a dungeon with one room, a boss, and a guard, as the steps before this one do. */
const saveDungeon = (bossX: number): void => {
  const mobs = [{ mobId: BOSS, count: 1 }, { mobId: GUARD, count: 1 }];
  const spawns = [createSpawn(BOSS, bossX, -8, { z: FLOOR_HEIGHT }), createSpawn(GUARD, 20, -8, { z: FLOOR_HEIGHT })];
  writeData(findDataFile('loot/mobs.json'), mobsSchema, [createMob({ id: BOSS, name: 'Oggleflint' }), createMob({ id: GUARD, name: 'Trogg' })]);
  writeData(findDataFile('dungeons.json'), dungeonsSchema, { [NAME]: createDungeon({ mobs, bossIds: [BOSS] }), [UNMAPPED]: createDungeon({ mobs, bossIds: [BOSS] }) });
  writeData(findDataFile('loot/version.json'), lootVersionSchema, { hash: 'a', build: '1', builtAt: 1, pools: 1, forever: { kills: 0, mobs: 0, submissions: 0, recordedUntil: 0 }, sources: [] });
  writeData(findDataFile('loot/pool/0.json'), lootPoolsSchema, new Map([[BOSS, createLootPool({ drops: [createDrop({ itemId: 5, units: 1 })] })]]));
  writeData(path.join(context.stateFolder, 'dungeons/spawns.json'), dungeonSpawnsSchema, { trashFactor: 10, runs: { [NAME]: { mapId: MAP, place: NAME, calmIds: [], mobs: spawns, objects: [] } } });
};

const saveClient = (): void => {
  const build = saveClientTables(context, { Map: `ID,WdtFileDataID\n${MAP},${INDEX}` });
  const folder = path.join(context.stateFolder, 'client', build);
  const [south, east, north, west, height] = [-20, -30, 60, 20, FLOOR_HEIGHT];
  const floor = [[south, east, height, north, east, height, north, west, height], [south, east, height, north, west, height, south, west, height]];
  const files = { [INDEX]: createPlacements([{ id: 1, fileId: MODEL }]), [MODEL]: createModel(77, [{ fileId: ROOM, box: { ...TEST_BOX, south: -5 } }]), [ROOM]: createRoom(floor), [PICTURE]: createTexture(16, [200, 0, 0]) };
  fs.mkdirSync(folder, { recursive: true });
  for (const [fileId, contents] of Object.entries(files)) fs.writeFileSync(path.join(folder, `${fileId}.bin`), contents);
  context.pages.set(`https://wago.tools/db2/DungeonEncounter/csv?build=${build}`, `ID,MapID,DifficultyID,Name_lang,OrderIndex\n1,${MAP},1,Oggleflint,100`);
  context.pages.set(`https://wago.tools/db2/WMOMinimapTexture/csv?build=${build}`, `ID,WMOID,GroupNum,BlockX,BlockY,FileDataID\n1,77,0,0,0,${PICTURE}`);
};

beforeEach(() => {
  saveClient();
  saveDungeon(50);
});

describe('dungeonRoutesStep', () => {
  it('writes the map of a dungeon, and the run of every dungeon', async () => {
    await dungeonRoutesStep.run(context);
    const map = readData(findDataFile('dungeon-maps/ragefire-chasm.json'), dungeonMapSchema);
    expect(map.pulls.map(({ bossId }) => bossId)).toEqual([null, BOSS]);
    expect(readData(findDataFile('dungeon-maps/ragefire-chasm.floors.json'), dungeonFloorsSchema).lowestHeight).toBe(FLOOR_HEIGHT);
    expect(fs.existsSync(findDataFile('dungeon-maps/ragefire-chasm.webp'))).toBe(true);
    expect(readData(findDataFile('dungeon-runs.json'), dungeonRunsSchema)).toMatchObject({ [NAME]: { map: 'ragefire-chasm' }, [UNMAPPED]: { map: null } });
    expect(readData(findDataFile('dungeon-pools.json'), dungeonLootSchema)[NAME]?.boss).toEqual([{ itemId: 5, unitsPerFullClear: 1, unitsPerBossRun: 1 }]);
  });

  it('works a route out again only when something changed', async () => {
    const countUpdates = async (): Promise<string | undefined> => {
      context.messages.length = 0;
      await dungeonRoutesStep.run(context);
      return context.messages.at(-1);
    };
    expect([await countUpdates(), await countUpdates()]).toEqual(['1 dungeons worked out', '0 dungeons worked out']);
    const { key, inputs } = readSavedRoutes(context)[NAME] ?? {};
    expect(inputs?.map((input) => input.split('=')[0])).toEqual(['file:2', 'file:3', 'file:4', 'file:4200', 'rows:DungeonEncounter:MapID:389', 'rows:WMOMinimapTexture:WMOID:77', 'wdt:389']);
    saveDungeon(40);
    expect(await countUpdates()).toBe('1 dungeons worked out');
    expect(readSavedRoutes(context)[NAME]?.key).not.toBe(key);
  });

  it('goes on when a dungeon fails', async () => {
    context.pages.clear();
    await dungeonRoutesStep.run(context);
    expect(context.messages.join('\n')).toContain(`${NAME} stays as it was`);
    expect(readSavedRoutes(context)).toEqual({});
    expect(readData(findDataFile('dungeon-runs.json'), dungeonRunsSchema)[NAME]?.map).toBeNull();
  }, 20_000);
});
