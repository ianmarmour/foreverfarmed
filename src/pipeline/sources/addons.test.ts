import { describe, expect, it, vi } from 'vitest';
import { useTestPipeline } from '../testing/server.ts';
import { countRecordedKills, readDropTables } from './drop-tables.ts';
import { readGathers } from './eg-link.ts';
import { readGatherMate, unpackPlace } from './gathermate.ts';
import { readNorgannonNpcs } from './norgannon.ts';
import { readQuestieItems, readQuestieNames, readQuestieNpcs, readQuestieObjects } from './questie.ts';
import { readSource } from './source-file.ts';

vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

const context = useTestPipeline();
const GITHUB = 'https://raw.githubusercontent.com';

describe('readSource', () => {
  const file = { url: 'https://example.com/file', name: 'folder/file.txt' };

  it('downloads a file once and keeps the copy', async () => {
    context.pages.set(file.url, 'text');
    expect(await readSource(file, context)).toBe('text');
    expect(await readSource(file, context)).toBe('text');
    expect(context.messages).toEqual(['folder/file.txt is new (0.0 MB)']);
  });

  it('uses the copy when the server has a problem', async () => {
    context.pages.set(file.url, 'text');
    await readSource(file, context);
    context.pages.clear();
    expect(await readSource(file, context)).toBe('text');
    expect(context.messages.at(-1)).toContain('folder/file.txt stays as it was');
  });

  it('reports a file that it never got', async () => {
    await expect(readSource(file, context)).rejects.toThrow('There is no copy of https://example.com/file yet');
  });
});

describe('the readers of QuestieDB', () => {
  const folder = `${GITHUB}/Questie/QuestieDB/master/data/Forever`;

  it('reads a character by the columns of its row', async () => {
    const row = `{'Totemic',2800,2900,53,54,1,{[361]={{40.5,60},{41}},[-1]={}},nil,361,nil,nil,414,"H",'Shaman',0}`;
    context.pages.set(`${folder}/foreverNpcDB.lua`, `QuestieDB.npcData = [[return {\n[7441] = ${row},\n[6]={'Kobold',nil,nil,1,2},\n}]]`);
    const npcs = await readQuestieNpcs(context);
    expect([...npcs.keys()]).toEqual([6, 7441]);
    expect(npcs.get(7441)).toEqual({
      name: 'Totemic',
      health: 2900,
      minLevel: 53,
      maxLevel: 54,
      rank: 1,
      spawns: new Map([[-1, []], [361, [{ x: 40.5, y: 60 }]]]),
      zoneId: 361,
      factionId: 414,
      friendlyTo: 'H',
      title: 'Shaman',
    });
    expect(npcs.get(6)).toMatchObject({ health: 0, friendlyTo: null, title: '' });
  });

  it('reads an object', async () => {
    context.pages.set(`${folder}/foreverObjectDB.lua`, `QuestieDB.objectData = [[return {[176589]={"Black Lotus",nil,nil,{[618]={{1,2}}}}}]]`);
    expect((await readQuestieObjects(context)).get(176589)).toEqual({ name: 'Black Lotus', spawns: new Map([[618, [{ x: 1, y: 2 }]]]) });
  });

  it('reads who gives an item', async () => {
    context.pages.set(`${folder}/foreverItemDB.lua`, "QuestieDB.itemData = [[return {[2447]={'Peacebloom',{3,4},{1618},nil,nil,nil,nil,nil,nil,15,nil,nil,nil,{66}},[7]={'Ring'}}]]");
    const items = await readQuestieItems(context);
    expect(items.get(2447)).toEqual({ mobIds: [3, 4], objectIds: [1618], requiredLevel: 15, vendorIds: [66] });
    expect(items.get(7)).toEqual({ mobIds: [], objectIds: [], requiredLevel: 0, vendorIds: [] });
  });

  it('reads the names in another language', async () => {
    const address = `${GITHUB}/Questie/QuestieDB/master/l10n/Forever/lookupNpcs/deDE.lua`;
    expect(await readQuestieNames('npc', 'deDE', context)).toEqual(new Map());
    context.pages.set(address, 'if locale ~= "deDE" then return {} end\nnames = [[return {[3]={"Wache","Titel"},[4]="Wolf",[5]={nil}}]]');
    expect(await readQuestieNames('npc', 'deDE', context)).toEqual(new Map([[3, 'Wache'], [4, 'Wolf']]));
  });

  it('reports a file without the table', async () => {
    context.pages.set(`${folder}/foreverObjectDB.lua`, 'nothing');
    await expect(readQuestieObjects(context)).rejects.toThrow('QuestieDB has no objectData any more.');
  });
});

describe('readDropTables', () => {
  const folder = `${GITHUB}/valcheffnet/DropTables/main/data`;
  const bucket = { kills: 3, lootable: 2, opened: 1, items: { 2589: { drops: 1, min: 2, max: 2, qty: 2 }, 159: { drops: 1 } }, money: { copper: 90, drops: 1 } };
  const guard = { name: 'Guard', minLevel: 57, maxLevel: 58, maps: { 1446: 3 }, from: { ann: 1, bob: { 2: 1, 5: 2 }, cid: 0 }, buckets: { 1: bucket, 5: { ...bucket, kills: 4 } }, skins: { skinned: 2, items: { 2318: { drops: 1, qty: 3 } } } };

  it('reads what was recorded of each mob', async () => {
    context.pages.set(`${folder}/shared.json`, JSON.stringify({ built: 1798145252, submissions: 12, mobs: { 40: guard, 41: { maps: {}, from: {}, buckets: {} } } }));
    context.pages.set(`${folder}/quest-items.json`, JSON.stringify({ items: [735] }));
    const tables = await readDropTables(context);
    expect(tables).toMatchObject({ builtAt: 1798145252, submissions: 12, questItemIds: new Set([735]) });
    expect(tables.mobs.get(40)).toMatchObject({ name: 'Guard', levels: [57, 58], maps: new Map([[1446, 3]]), recorders: new Set(['ann', 'bob', 'cid']), killsPerPlayer: 3 });
    expect(tables.mobs.get(40)?.groups[0]).toEqual({
      groupSize: 1,
      kills: 3,
      corpses: 2,
      opened: 1,
      items: new Map([[159, { drops: 1, units: 1 }], [2589, { drops: 1, units: 2 }]]),
      coin: { copper: 90, drops: 1 },
    });
    expect(tables.mobs.get(40)?.skins).toEqual({ skinned: 2, items: new Map([[2318, { drops: 1, units: 3 }]]) });
    expect(tables.mobs.get(41)).toMatchObject({ name: null, levels: null, skins: null, killsPerPlayer: null });
    expect(countRecordedKills(tables)).toEqual(new Map([[40, 7], [41, 0]]));
  });

  it('does without the list of quest items', async () => {
    context.pages.set(`${folder}/shared.json`, JSON.stringify({ built: 1, submissions: 0, mobs: {} }));
    expect((await readDropTables(context)).questItemIds.size).toBe(0);
  });
});

describe('readNorgannonNpcs', () => {
  it('reads each record', async () => {
    const text = String.raw`R(5,"The \"Boss\"",[[minLevel=60,maxLevel=62,rank=1,zone=616,reaction="",factionTemplate=14,respawn=300,spawns={[616]={{1,2},{3,4}}}]])R(6,"B",[[]])`;
    context.pages.set(`${GITHUB}/zmarotrix/NorgannonDB/main/data/npcs.lua`, text);
    const npcs = await readNorgannonNpcs(context);
    expect(npcs.size).toBe(2);
    expect(npcs.get(5)).toMatchObject({ name: 'The "Boss"', maxLevel: 62, friendlyTo: null, factionId: 14, respawnSeconds: 300, spawns: new Map([[616, [{ x: 1, y: 2 }, { x: 3, y: 4 }]]]) });
  });
});

describe('readGatherMate', () => {
  it('unpacks a place', () => {
    expect(unpackPlace(3570285000)).toEqual({ x: 35.7, y: 28.5 });
  });

  it('reads the names and the pins of both professions', async () => {
    const constants = '["Herb Gathering"] = { ["Peacebloom"] = { id = 401, variants = { "Wilted Peacebloom" } } },\n["Mining"] = { ["Copper Vein"] = 201, ["Old Copper"] = 201 }';
    context.pages.set(`${GITHUB}/Nevcairiel/GatherMate2/master/Constants.lua`, constants);
    context.pages.set(`${GITHUB}/Nevcairiel/GatherMate2_Data/master/forever/HerbalismData.lua`, 'DB = {[1411] = {[3570285000] = 401}}');
    context.pages.set(`${GITHUB}/Nevcairiel/GatherMate2_Data/master/forever/MiningData.lua`, 'DB = {}');
    const [herbs, ores] = await readGatherMate(context);
    expect(herbs).toEqual({ profession: 'herbalism', names: new Map([[401, ['Peacebloom', 'Wilted Peacebloom']]]), pins: new Map([[1411, [{ x: 35.7, y: 28.5, kindId: 401 }]]]) });
    expect(ores?.names).toEqual(new Map([[201, ['Copper Vein', 'Old Copper']]]));
  });
});

describe('readGathers', () => {
  const folder = `${GITHUB}/JIVESCORP/eg-link-output-wowf/main/data`;

  it('reads the versions from the oldest wanted on, the newest first', async () => {
    const createLoot = (gathers: number): string =>
      JSON.stringify({ sources: { 'object:1618|spell:2366': { windows: gathers, items: { 2447: { quantity: 8 } } }, 'object:1618|spell:2366|group': { windows: 1 }, 'npc:5': { windows: 9 } } });
    const loot = { loot: { records: 1 } };
    context.pages.set(`${folder}/index.json`, JSON.stringify({ products: { wowf: { '1.60.1.999': loot, '1.60.1.71542': loot, '1.60.1.71619': loot, '1.60.1.71700': {} } } }));
    context.pages.set(`${folder}/wowf/1.60.1.71542/loot.json`, createLoot(2));
    context.pages.set(`${folder}/wowf/1.60.1.71619/loot.json`, createLoot(3));
    const none = { nodeId: 1618, gathers: 1, units: new Map() };
    expect(await readGathers('1.60.1.71542', context)).toEqual([
      [{ nodeId: 1618, gathers: 3, units: new Map([[2447, 8]]) }, none],
      [{ nodeId: 1618, gathers: 2, units: new Map([[2447, 8]]) }, none],
    ]);
  });

  it('gives nothing without the list of versions', async () => {
    expect(await readGathers('1.60.1.71542', context)).toEqual([]);
  });
});
