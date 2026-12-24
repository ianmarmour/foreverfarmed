// What AllTheThings' database says about each dungeon of WoW Forever. The loot step downloads its files, which are read as
// text and never run. https://github.com/ATTWoWAddon/AllTheThings
import fs from 'node:fs';
import path from 'node:path';
import type { PipelineContext } from '../step.ts';

/** A dungeon's level, or 0 when the file has none, and its bosses. */
interface DungeonGuide {
  readonly level: number;
  readonly bossIds: readonly number[];
}

/** What a quest sends players to. */
interface QuestTarget {
  readonly kind: 'npc' | 'object' | 'item';
  readonly id: number;
}

/** A quest of a dungeon. */
interface DungeonQuest {
  readonly name: string;
  /** Who gives it, and what has to be killed, used, or found for it. */
  readonly targets: readonly QuestTarget[];
}

/** Something that Undermine Reals buy. */
interface RealOffer {
  readonly itemId: number;
  readonly cost: number;
}

/** Which bosses give an Undermine Real once a day, and what those buy. */
interface RealGuide {
  readonly bossIds: ReadonlySet<number>;
  readonly offers: readonly RealOffer[];
}

const FOLDER = 'src/att/.contrib/.db/forever';
/** The files that aren't named after their dungeon. */
const FILE_NAMES: ReadonlyMap<string, string> = new Map([
  ['Sunken Temple', "the temple of atal'hakkar"],
  ['Hyjal Summit', '1.0 - hyjal summit'],
  ['Barrow Deeps', '1.0 - barrow deeps'],
]);

/** The creatures of a boss fight, as a list in braces or a single one. */
const FIGHT = /\be\(\d+, \{[^\n]*\n\s*(?:creatureID|crs?)\s*=\s*(?:\{(?<list>[^}]*)\}|(?<single>\d+))/g;
/** Without fights yet, a file has a section for each boss. */
const SECTION = /^\t\tn\((\d+), \{/gm;
const FIGHT_END = /^\t\t\}\)/m;
const LISTED_ID = /(\d+)\s*,/g;
const ITEM = /\bi\((\d+)/g;
const LEVEL = /^\t(?:--\s*)?lvl = (\d+)/m;
const QUESTS = /\bn\(QUESTS, \{/;
const QUEST = /^(?<indent>\t+)q\(\d+, \{[^\n]*?--\s*(?<name>[^\n]+)$/gm;
/** What is behind a quest's name in its comment: its side, or its part of a chain, such as `[2/3]`. */
const QUEST_SUFFIX = /\s*[[(](?:Alliance|Horde|A|H|\d+\/\d+)[\])]/g;
/** The quests are at a depth of two tabs, and this ends their section. */
const QUESTS_END = /^\t{2}\}\)/m;
/** The characters that the last quest of a file can have at most. */
const LONGEST_QUEST = 3000;
const QUEST_TARGET = /\{\s*"(?<kind>[ion])",\s*(?<id>\d+)|\b(?:qgs?|crs?)\s*=\s*(?:\{(?<list>[^}]*)\}|(?<single>\d+))/g;
const TARGET_KINDS: ReadonlyMap<string, QuestTarget['kind']> = new Map([['n', 'npc'], ['o', 'object'], ['i', 'item']]);
const REAL_BOSS = /\bhqt\(\d+, name\(HEADERS\.NPC, (\d+)\)\)/g;
/** A creature with its name in the comment behind it, such as `260152,	-- Frost Elemental`. */
const NAMED_ID = /(?:\bn\(|creatureID = |\bcrs? = \{?\s*|^\s*)(\d{5,})(?:, \{| \},|,)\s*--\s*([^\n<]+)/gm;
const REAL_OFFER = /\btur\((\d+), i\((\d+)/g;

/** The numbers that a pattern captures first. */
const matchIds = (text: string, pattern: RegExp): readonly number[] => [...text.matchAll(pattern)].map(([, id]) => Number(id));

/** The text of a file, or an empty text when there is none. */
const readGuideText = (name: string, { stateFolder }: PipelineContext): string => {
  const file = path.join(stateFolder, FOLDER, name);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
};

const readDungeonText = (dungeon: string, context: PipelineContext): string =>
  readGuideText(`dungeons & raids/${FILE_NAMES.get(dungeon) ?? dungeon.toLowerCase().replace(': ', ' - ')}.lua`, context);

/**
 * The names that the files of the dungeons give in comments, for the few creatures that no other source names. Some of the
 * numbers are items or quests, so only look up the number of a creature.
 */
const readDungeonNames = ({ stateFolder }: PipelineContext): ReadonlyMap<number, string> => {
  const folder = path.join(stateFolder, FOLDER, 'dungeons & raids');
  const names = new Map<number, string>();
  for (const file of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
    for (const [, id, name = ''] of fs.readFileSync(path.join(folder, file), 'utf8').matchAll(NAMED_ID)) {
      if (!names.has(Number(id))) names.set(Number(id), name.trim());
    }
  }
  return names;
};

/** What a mob drops, or null when too few of its corpses were recorded. */
type FindDrops = (mobId: number) => ReadonlySet<number> | null;

/** The bosses among the mobs of a fight. The ones that are known to drop none of its items, when another does, are not. */
const pickBosses = (mobIds: readonly number[], itemIds: readonly number[], findDrops: FindDrops): readonly number[] => {
  const givesItems = (mobId: number): boolean => itemIds.some((itemId) => findDrops(mobId)?.has(itemId));
  return mobIds.some(givesItems) ? mobIds.filter((mobId) => givesItems(mobId) || !findDrops(mobId)) : mobIds;
};

const parseDungeonGuide = (text: string, findDrops: FindDrops): DungeonGuide => {
  const bossIds = [...text.matchAll(FIGHT)].flatMap(({ groups, index }) => {
    if (groups?.single) return [Number(groups.single)];
    const [fight = ''] = text.slice(index).split(FIGHT_END);
    return pickBosses(matchIds(groups?.list ?? '', LISTED_ID), matchIds(fight, ITEM), findDrops);
  });
  return { level: Number(LEVEL.exec(text)?.[1] ?? 0), bossIds: [...new Set(bossIds.length > 0 ? bossIds : matchIds(text, SECTION))] };
};

/** The creatures, objects, and items that the text of a quest names. */
const parseQuestTargets = (text: string): readonly QuestTarget[] =>
  [...text.matchAll(QUEST_TARGET)].flatMap(({ groups }): readonly QuestTarget[] => {
    const kind = TARGET_KINDS.get(groups?.kind ?? '');
    if (kind) return [{ kind, id: Number(groups?.id) }];
    const ids = groups?.single ? [Number(groups.single)] : matchIds(groups?.list ?? '', LISTED_ID);
    return ids.map((id) => ({ kind: 'npc', id }));
  });

/** Lists the quests of a dungeon's file. The quests that belong to another one are left out. */
const parseDungeonQuests = (text: string): readonly DungeonQuest[] => {
  const start = text.search(QUESTS);
  const section = start < 0 ? '' : text.slice(start);
  const all = [...section.matchAll(QUEST)];
  const quests = all.filter(({ groups }) => groups?.indent === all[0]?.groups?.indent);
  return quests.map(({ groups, index }, position) => {
    const [part = ''] = section.slice(index, quests[position + 1]?.index ?? index + LONGEST_QUEST).split(QUESTS_END);
    return { name: (groups?.name ?? '').replace(QUEST_SUFFIX, '').trim(), targets: parseQuestTargets(part) };
  });
};

const parseRealGuide = (text: string): RealGuide => ({
  bossIds: new Set(matchIds(text, REAL_BOSS)),
  offers: [...text.matchAll(REAL_OFFER)].map(([, cost, itemId]) => ({ itemId: Number(itemId), cost: Number(cost) })),
});

const readRealGuide = (context: PipelineContext): RealGuide => parseRealGuide(readGuideText('expansion features/undermine trader.lua', context));

export { parseDungeonGuide, parseDungeonQuests, parseRealGuide, readDungeonNames, readDungeonText, readRealGuide };
export type { DungeonGuide, DungeonQuest, FindDrops, QuestTarget, RealGuide, RealOffer };
