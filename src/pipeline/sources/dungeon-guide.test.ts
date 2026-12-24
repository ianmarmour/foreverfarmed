import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { useTestPipeline } from '../testing/server.ts';
import { readRecordedKills } from './drop-tables.ts';
import { parseDungeonGuide, parseRealGuide, readDungeonText } from './dungeon-guide.ts';

const context = useTestPipeline();

/** A file with a single boss, a fight of three mobs that gives item 70, and the level of the dungeon. */
const FIGHTS = `
	-- lvl = 58,
		e(1, {	-- Warden
			creatureID = 11,
			groups = { i(60) },
		}),
		e(2, {	-- The Council
			crs = {
				21,	-- Keeper
				22,	-- Guard
				23,	-- Priest
			},
			groups = { i(70) },
		}),
`;

describe('parseDungeonGuide', () => {
  it('reads the level and the mobs of each fight', () => {
    expect(parseDungeonGuide(FIGHTS, () => null)).toEqual({ level: 58, bossIds: [11, 21, 22, 23] });
  });

  it('leaves out a mob that is known to drop nothing of its fight', () => {
    const drops = new Map([[21, new Set([70])], [22, new Set([5])]]);
    expect(parseDungeonGuide(FIGHTS, (mobId) => drops.get(mobId) ?? null).bossIds).toEqual([11, 21, 23]);
  });

  it('takes the sections of a file without fights', () => {
    expect(parseDungeonGuide('\t\tn(31, {\n\t\t}),\n\t\tn(32, {\n\t\t\tn(33, {', () => null)).toEqual({ level: 0, bossIds: [31, 32] });
  });
});

describe('parseRealGuide', () => {
  it('reads the bosses that give Reals and what those buy', () => {
    const text = 'hqt(90001, name(HEADERS.NPC, 9019)), tur(5, i(249999, {})), tur(12, i(250000))';
    expect(parseRealGuide(text)).toEqual({ bossIds: new Set([9019]), offers: [{ itemId: 249999, cost: 5 }, { itemId: 250000, cost: 12 }] });
  });
});

describe('readDungeonText', () => {
  it('finds the file of a dungeon, or gives an empty text', () => {
    const folder = path.join(context.stateFolder, 'src/att/.contrib/.db/forever/dungeons & raids');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'excavation site - wetlands.lua'), 'digs');
    fs.writeFileSync(path.join(folder, "the temple of atal'hakkar.lua"), 'temple');
    expect(['Excavation Site: Wetlands', 'Sunken Temple', 'Uldaman'].map((name) => readDungeonText(name, context))).toEqual(['digs', 'temple', '']);
  });
});

describe('readRecordedKills', () => {
  it('adds up the kills of every level', async () => {
    const mobs = { 1: { name: 'Guard', buckets: { 57: { kills: 3 }, 58: { kills: 4, opened: 2 }, 59: {} } }, 2: {} };
    context.pages.set('https://raw.githubusercontent.com/valcheffnet/DropTables/main/data/shared.json', JSON.stringify({ built: 'today', mobs }));
    expect(await readRecordedKills(context)).toEqual(new Map([[1, 7], [2, 0]]));
  });
});
