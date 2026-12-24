// What AllTheThings' files (https://github.com/ATTWoWAddon/AllTheThings) say about each dungeon, for the dungeon routes. The loot
// step downloads them; they are only read as text.
import fs from 'node:fs';
import path from 'node:path';

/** What AllTheThings' file for a dungeon says of it: its level, and its boss encounters (the creatures each names; a file
 *  with no encounters yet, as Barrow Deeps', has a section for each boss instead). */
export interface AttDungeon { level: number; bosses: number[] }
const DUNGEON_FILES: Record<string, string> = { 'Sunken Temple': "the temple of atal'hakkar", 'Hyjal Summit': '1.0 - hyjal summit', 'Barrow Deeps': '1.0 - barrow deeps' };
const dungeonFile = (stateDir: string, place: string): string => {
  const file = path.join(stateDir, 'att/.contrib/.db/forever/dungeons & raids', `${DUNGEON_FILES[place] ?? place.toLowerCase().replace(': ', ' - ')}.lua`);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
};
export function attDungeon(stateDir: string, place: string, drops: (id: number) => Set<number> | null = () => null): AttDungeon {
  const text = dungeonFile(stateDir, place);
  if (!text) return { level: 0, bosses: [] };
  const bosses = [...text.matchAll(/\be\(\d+, \{[^\n]*\n\s*(?:creatureID|crs?)\s*=\s*(?:\{([^}]*)\}|(\d+))/g)]
    .flatMap((m) => {
      if (m[2]) return [+m[2]];
      // A fight listed with several mobs: those known to drop none of its items, when another does, are its trash.
      const ids = [...m[1]!.matchAll(/(\d+)\s*,/g)].map((x) => +x[1]!), items = [...text.slice(m.index).split(/^\t\t\}\)/m)[0]!.matchAll(/\bi\((\d+)/g)].map((x) => +x[1]!);
      const gives = ids.filter((id) => { const d = drops(id); return d && items.some((i) => d.has(i)); });
      return gives.length ? ids.filter((id) => gives.includes(id) || !drops(id)) : ids;
    });
  if (!bosses.length) bosses.push(...[...text.matchAll(/^\t\tn\((\d+), \{/gm)].map((m) => +m[1]!));
  return { level: Number(/^\t(?:--\s*)?lvl = (\d+)/m.exec(text)?.[1] ?? 0), bosses: [...new Set(bosses)] };
}

/** The quests a dungeon's file lists, with what each needs: creatures ('n': given by, killed or talked to), objects ('o')
 *  and items ('i'). */
export interface AttQuest { id: number; name: string; needs: ['n' | 'o' | 'i', number][] }
export function attQuests(stateDir: string, place: string): AttQuest[] {
  const text = dungeonFile(stateDir, place), at = text.search(/\bn\(QUESTS, \{/);
  if (at < 0) return [];
  // One quest runs up to the next at the same depth.
  const starts = [...text.slice(at).matchAll(/^(\t+)q\((\d+), \{[^\n]*?--\s*([^\n]+)$/gm)], depth = starts[0]?.[1]!.length;
  return starts.filter((s) => s[1]!.length === depth).map((s, i, all): AttQuest => {
    const part = text.slice(at + s.index, at + (all[i + 1]?.index ?? s.index + 3000)).split(/^\t{2}\}\)/m)[0]!;
    const needs = [...part.matchAll(/\{\s*"([ion])",\s*(\d+)|\b(?:qgs?|crs?)\s*=\s*(?:\{([^}]*)\}|(\d+))/g)].flatMap((m): AttQuest['needs'] =>
      m[1] ? [[m[1] as 'n' | 'o' | 'i', +m[2]!]] : m[4] ? [['n', +m[4]]] : [...m[3]!.matchAll(/(\d+)\s*,/g)].map((x) => ['n', +x[1]!]));
    return { id: +s[2]!, name: s[3]!.replace(/\s*[[(](?:Alliance|Horde|A|H|\d+\/\d+)[\])]/g, '').trim(), needs };
  });
}

/** Names AllTheThings' dungeon files give creatures in their comments ("260152,	-- Frost Elemental"), for the few no source
 *  names. The numbers aren't told apart from item or quest ids: only look up a creature's. */
export function attDungeonNames(stateDir: string): Map<number, string> {
  const dir = path.join(stateDir, 'att/.contrib/.db/forever/dungeons & raids'), names = new Map<number, string>();
  if (!fs.existsSync(dir)) return names;
  for (const f of fs.readdirSync(dir)) for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/(?:\bn\(|creatureID = |\bcrs? = \{?\s*|^\s*)(\d{5,})(?:, \{| \},|,)\s*--\s*([^\n<]+)/gm)) if (!names.has(+m[1]!)) names.set(+m[1]!, m[2]!.trim());
  return names;
}
