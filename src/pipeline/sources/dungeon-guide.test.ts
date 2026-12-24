import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { useTestPipeline } from '../testing/server.ts';
import { parseDungeonGuide, parseDungeonQuests, parseRealGuide, readDungeonNames, readDungeonText } from './dungeon-guide.ts';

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

describe('parseDungeonQuests', () => {
  const quests = `
		n(QUESTS, {
			q(168, {	-- Collecting Memories [1/2]
				qg = 656,	-- Wilder Thistlenettle
				groups = {
					q(9, {	-- Its other half
						provider = { "i", 1894 },	-- Miners' Union Card
					}),
				},
			}),
			q(169, {	-- The Defias Brotherhood
				["providers"] = {
					{ "o", 50 },
					{ "n", 7 },
				},
				crs = { 1, 2, },
			}),
		}),
		n(3, {	-- Rhahkzor
			provider = { "i", 5 },`;

  it('names what each quest needs', () => {
    expect(parseDungeonQuests(quests)).toEqual([
      { name: 'Collecting Memories', targets: [{ kind: 'npc', id: 656 }, { kind: 'item', id: 1894 }] },
      { name: 'The Defias Brotherhood', targets: [{ kind: 'object', id: 50 }, { kind: 'npc', id: 7 }, { kind: 'npc', id: 1 }, { kind: 'npc', id: 2 }] },
    ]);
  });

  it('gives nothing for a file without quests', () => {
    expect(parseDungeonQuests(FIGHTS)).toEqual([]);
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

describe('readDungeonNames', () => {
  it('takes the first name of each creature from the comments', () => {
    const folder = path.join(context.stateFolder, 'src/att/.contrib/.db/forever/dungeons & raids');
    expect(readDungeonNames(context).size).toBe(0);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'one.lua'), '\tn(249225, {\t-- Ghostfang Alpha\n\t\tcr = 260152,\t-- Frost Elemental <Cold>\n\t\t260152,\t-- Another\n\t\t["cost"] = 12345\n');
    expect(readDungeonNames(context)).toEqual(new Map([[249225, 'Ghostfang Alpha'], [260152, 'Frost Elemental']]));
  });
});
