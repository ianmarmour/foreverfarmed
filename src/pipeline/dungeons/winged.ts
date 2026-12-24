// The dungeons whose wings are runs of their own, such as the four wings of the Scarlet Monastery.

/** One wing of a dungeon. */
interface Wing {
  readonly name: string;
  /** Where the wing's section starts in AllTheThings' file. */
  readonly start: RegExp;
  /** How many players it is for, when that isn't five. */
  readonly groupSize: number | null;
}

interface WingedDungeon {
  readonly mapId: number;
  readonly wings: readonly Wing[];
}

const WINGED_DUNGEONS: ReadonlyMap<string, WingedDungeon> = new Map([
  ['Dire Maul', {
    mapId: 429,
    wings: [
      { name: 'Dire Maul East', start: /DIREMAUL_SUBMAP\(\d+, \w+, \{\s*--[^\n]*\(East\)/, groupSize: null },
      { name: 'Dire Maul North', start: /DIREMAUL_SUBMAP\(\d+, \w+, \{\s*--[^\n]*\(North\)/, groupSize: null },
      { name: 'Dire Maul West', start: /DIREMAUL_SUBMAP\(\d+, \w+, \{\s*--[^\n]*\(West\)/, groupSize: null },
    ],
  }],
  ['Stratholme', {
    mapId: 329,
    wings: [
      { name: 'Stratholme Live', start: /\bn\(MAIN_GATE, \{/, groupSize: null },
      { name: 'Stratholme Undead', start: /\bn\(SERVICE_ENTRANCE, \{/, groupSize: null },
    ],
  }],
  ['Scarlet Monastery', {
    mapId: 189,
    wings: [
      { name: 'Scarlet Monastery Graveyard', start: /\bn\(SCARLET_MONASTERY_GRAVEYARD_HEADER, \{/, groupSize: null },
      { name: 'Scarlet Monastery Library', start: /\bn\(SCARLET_MONASTERY_LIBRARY_HEADER, \{/, groupSize: null },
      { name: 'Scarlet Monastery Armory', start: /\bn\(SCARLET_MONASTERY_ARMORY_HEADER, \{/, groupSize: null },
      { name: 'Scarlet Monastery Cathedral', start: /\bn\(SCARLET_MONASTERY_CATHEDRAL_HEADER, \{/, groupSize: null },
    ],
  }],
  ['Blackrock Spire', {
    mapId: 229,
    wings: [
      { name: 'Lower Blackrock Spire', start: /\bn\(LOWER_BLACKROCK_SPIRE, \{/, groupSize: null },
      { name: 'Upper Blackrock Spire', start: /\bn\(UPPER_BLACKROCK_SPIRE, \{/, groupSize: 10 },
    ],
  }],
]);

/** A creature by its own entry, in a list of creatures, or as the only one of something. */
const CREATURE = /\bn\((?<entry>\d+)|\bcrs?\s*=\s*\{(?<list>[^}]*)\}|\b(?:cr|creatureID)\s*=\s*(?<single>\d+)/g;

const listCreatures = (text: string): readonly number[] =>
  [...text.matchAll(CREATURE)].flatMap(({ groups }) => [...(groups?.list ?? groups?.entry ?? groups?.single ?? '').matchAll(/\d+/g)].map(([id]) => Number(id)));

/** The wing whose section names each creature most often, by mob ID, or null when the file has no sections for wings. */
const fileMobs = (text: string, wings: readonly Wing[]): ReadonlyMap<number, string> | null => {
  const starts = wings
    .map(({ name, start }) => ({ name, at: text.search(start) }))
    .filter(({ at }) => at >= 0)
    .toSorted((first, second) => first.at - second.at);
  if (starts.length < 2) return null;
  const mentions = starts.flatMap(({ name, at }, index) => listCreatures(text.slice(at, starts[index + 1]?.at)).map((mobId) => ({ mobId, name })));
  return new Map([...Map.groupBy(mentions, ({ mobId }) => mobId)].map(([mobId, named]) => [mobId, findMostNamed(named.map(({ name }) => name))]));
};

/** The name that comes up most often, or the first of those that come up equally often. */
const findMostNamed = (names: readonly string[]): string => {
  const [[name] = ['']] = [...Map.groupBy(names, (each) => each)].toSorted(([, first], [, second]) => second.length - first.length);
  return name;
};

export { WINGED_DUNGEONS, fileMobs };
export type { Wing, WingedDungeon };
