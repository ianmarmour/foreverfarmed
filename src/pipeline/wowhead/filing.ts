// Turns the pages that the wowhead tool read into records.
import { PINNED_MAPS } from '../dungeons/places/pinned-places.ts';
import type { RecordedDrop, RecordedLoot, WowheadPages, WowheadRecord } from '../sources/wowhead.ts';
import type { PageTable, WowheadPage } from './page.ts';

const RANKS: ReadonlyMap<string, number> = new Map([
  ['Elite', 1],
  ['Rare Elite', 2],
  ['Boss', 3],
  ['Rare', 4],
]);
/** The dungeons that show their mobs by these pins. */
const PINNED_TITLES: ReadonlySet<string> = new Set(PINNED_MAPS.map(({ title }) => title));

/** Finds what follows a label in the facts, such as `Elite` for `Classification`. */
const findFact = (facts: readonly string[], label: string): string | null => facts.find((fact) => fact.startsWith(`${label}:`))?.slice(label.length + 1).trim() ?? null;

/** Reads "8 58", which is silver and copper. Gold comes first when there is any. */
const readCoin = (facts: readonly string[]): number | null => {
  const worth = findFact(facts, 'Worth');
  if (!worth || !/^[\d ]+$/.test(worth)) return null;
  return worth.split(/\s+/).reduce((copper, part) => copper * 100 + Number(part), 0) || null;
};

const readLevels = (facts: readonly string[]): readonly [number, number] | null => {
  const [, low, high] = /^(\d+)(?: - (\d+))?$/.exec(findFact(facts, 'Level') ?? '') ?? [];
  return low === undefined ? null : [Number(low), Number(high ?? low)];
};

/** Reads how many come at a time, such as "1-3". */
const readStack = (stack = '1'): Pick<RecordedDrop, 'average' | 'most'> => {
  const [least = 1, most = least] = stack.split('-').map(Number);
  return least + most > 2 ? { average: (least + most) / 2, most } : { average: null, most: 1 };
};

/** Adds up a table. Its rows can count different numbers of corpses, so each count becomes one of the largest number. */
const readLoot = ({ rows }: PageTable): RecordedLoot => {
  const total = Math.max(0, ...rows.map(({ outOf }) => outOf ?? 0));
  const drops = rows.flatMap(({ id, drops: seen, outOf, stack }): [number, RecordedDrop][] =>
    seen === null || !outOf ? [] : [[id, { seen: Math.round((seen / outOf) * total), ...readStack(stack) }]],
  );
  return { total, drops: new Map(drops) };
};

const createRecord = ({ kind, wowhead }: WowheadPage): WowheadRecord => {
  const { name, fetchedAt, facts, maps, tables } = wowhead;
  const findLoot = (wanted: string): RecordedLoot | null => {
    const table = tables.find((entry) => entry.kind === wanted);
    return table ? readLoot(table) : null;
  };
  const pinned = kind === 'object' ? maps : maps.filter((map) => PINNED_TITLES.has(map.name));
  return {
    name,
    day: fetchedAt.slice(0, 10),
    rank: kind === 'npc' ? (RANKS.get(findFact(facts, 'Classification') ?? '') ?? 0) : null,
    levels: kind === 'npc' ? readLevels(facts) : null,
    coin: readCoin(facts),
    loot: findLoot('drops') ?? findLoot('contents'),
    skins: findLoot('skinning'),
    pins: new Map(pinned.map((map) => [map.name, map.coords.map(([x, y]) => ({ x, y }))])),
  };
};

/** Adds the pages to the ones on file. A page that was read again takes the place of its last record. */
const filePages = (onFile: WowheadPages, pages: readonly WowheadPage[], log: (message: string) => void): WowheadPages => {
  const filed: WowheadPages = { ...onFile };
  for (const page of pages) {
    const record = createRecord(page);
    if (record.loot || record.skins || record.coin) filed[`${page.kind}:${page.id}`] = record;
    else log(`${page.kind} ${page.id} ${record.name} has nothing recorded`);
  }
  return filed;
};

export { filePages };
