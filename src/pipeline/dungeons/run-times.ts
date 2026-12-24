// How long groups take in each dungeon. MetaBot's players record their runs with combat logs, and its page of a dungeon says
// how long they are. The pages are read once a week, one at a time.
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { z } from 'zod';
import type { RecordedTime } from '../../schema/dungeon.ts';
import { attempt } from '../fallback.ts';
import { readOptionalData, writeData } from '../files.ts';
import type { PipelineContext } from '../step.ts';

/** The time of one dungeon. */
type DungeonTime = Omit<RecordedTime, 'dungeons'>;

/** The name of each dungeon's page. */
const PAGES: ReadonlyMap<string, string> = new Map([
  ['Ragefire Chasm', 'ragefire-chasm'],
  ['The Deadmines', 'deadmines'],
  ['Wailing Caverns', 'wailing-caverns'],
  ['Shadowfang Keep', 'shadowfang-keep'],
  ['Blackfathom Deeps', 'blackfathom-deeps'],
  ['The Stockade', 'stormwind-stockade'],
  ['Gnomeregan', 'gnomeregan'],
  ['Razorfen Kraul', 'razorfen-kraul'],
  ['Razorfen Downs', 'razorfen-downs'],
  ['Uldaman', 'uldaman'],
  ["Zul'Farrak", 'zulfarrak'],
  ['Maraudon', 'maraudon'],
  ['Sunken Temple', 'sunken-temple'],
  ['Scholomance', 'scholomance'],
  ['Hall of Thanes', 'the-hall-of-thanes'],
  ['Ruins of Lordaeron', 'ruins-of-lordaeron'],
  ['Excavation Site: Wetlands', 'excavation-site-wetlands'],
  ['City of Dalaran', 'city-of-dalaran'],
  ['The Drowned City', 'the-drowned-city'],
  ["Krol'dok Stronghold", 'kroldok-stronghold'],
  ['Alcaz Prison', 'alcaz-prison'],
  ['Blackmaw Hold', 'blackmaw-hold'],
  ["The Shaper's Terrace", 'the-shapers-terrace'],
]);

/**
 * MetaBot has one page for all wings of a dungeon. These are the middle of the runs on video that wowforever.vi.ki timed for
 * each wing, as of December 19, 2026.
 */
const WING_TIMES: readonly RecordedTime[] = [
  { minutes: 31, runs: 2, dungeons: ['Dire Maul East'] },
  { minutes: 34, runs: 2, dungeons: ['Dire Maul North'] },
  { minutes: 47, runs: 3, dungeons: ['Dire Maul West'] },
  { minutes: 41, runs: 7, dungeons: ['Stratholme Live'] },
  { minutes: 35, runs: 11, dungeons: ['Stratholme Undead'] },
  { minutes: 53, runs: 7, dungeons: ['Lower Blackrock Spire'] },
  { minutes: 42, runs: 9, dungeons: ['Upper Blackrock Spire'] },
  { minutes: 122, runs: 5, dungeons: ['Blackrock Depths'] },
  { minutes: 20, runs: 1, dungeons: ['Scarlet Monastery Armory'] },
  { minutes: 22.5, runs: 2, dungeons: ['Scarlet Monastery Cathedral'] },
  { minutes: 34.5, runs: 1, dungeons: ['Scarlet Monastery Library', 'Scarlet Monastery Graveyard'] }, // all four wings took 77 minutes
];

const WEEK = 7 * 24 * 3_600_000;
/** Milliseconds between two pages, to go easy on the server. */
const PAUSE = 1500;
const TIMEOUT = 20_000;
/** What a server answers when it doesn't want to be read. */
const REFUSED: ReadonlySet<number> = new Set([403, 429]);
const MIN_RUNS = 20;
const MIN_MINUTES = 5;
const MAX_MINUTES = 300;

/**
 * Reads the time that the quicker quarter of the full runs stay under, which is a group that knows the place. Gives null when
 * the page doesn't say it, or when it comes from too few runs.
 */
const parseRunTime = (html: string): DungeonTime | null => {
  const text = html
    .replaceAll(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll(/\s+/g, ' ');
  const minutes = Number(/Half of runs take (\d+)\s*–\s*\d+ min/.exec(text)?.[1] ?? 0);
  const runs = Number(/Run times use the ([\d,]+) runs/.exec(text)?.[1]?.replaceAll(',', '') ?? 0);
  const isUsable = text.includes('Median full clear') && minutes >= MIN_MINUTES && minutes <= MAX_MINUTES && runs >= MIN_RUNS;
  return isUsable ? { minutes, runs } : null;
};

const storedTime = z.tuple([z.number(), z.number()]);
/** `state/dungeons/times.json`: when the pages were read, and what they said. */
const timesSchema = z.strictObject({
  at: z.number(),
  times: z.record(
    z.string(),
    z.codec(storedTime, z.custom<DungeonTime>(), {
      decode: ([minutes, runs]): DungeonTime => ({ minutes, runs }),
      encode: ({ minutes, runs }): z.output<typeof storedTime> => [minutes, runs],
    }),
  ),
});

/** Reads every page, and stops when the server refuses one. */
const downloadTimes = async (context: PipelineContext): Promise<Readonly<Record<string, DungeonTime>>> => {
  const times: Record<string, DungeonTime> = {};
  for (const [dungeon, page] of PAGES) {
    const url = `https://metabot.gg/en/wow-forever/dungeons/${page}`;
    const response = await attempt(context, { task: () => fetch(url, { signal: AbortSignal.timeout(TIMEOUT) }), consequence: `${dungeon} keeps its last time`, fallback: null });
    if (response && REFUSED.has(response.status)) {
      context.log(`metabot.gg refused with HTTP ${response.status}, so the other dungeons keep their last times`);
      break;
    }
    const time = response?.ok ? parseRunTime(await response.text()) : null;
    if (time) times[dungeon] = time;
    await setTimeout(PAUSE);
  }
  context.log(`read the run times of ${Object.keys(times).length} of ${PAGES.size} dungeons`);
  return times;
};

/** The recorded times of the dungeons that the site has. */
const updateRunTimes = async (dungeons: ReadonlySet<string>, context: PipelineContext): Promise<readonly RecordedTime[]> => {
  const file = path.join(context.stateFolder, 'dungeons/times.json');
  const last = readOptionalData(file, timesSchema) ?? { at: 0, times: {} };
  const isFresh = Date.now() - last.at <= WEEK;
  const times = isFresh ? last.times : { ...last.times, ...(await downloadTimes(context)) };
  if (!isFresh) writeData(file, timesSchema, { at: Date.now(), times });
  const recorded = Object.entries(times).map(([dungeon, time]): RecordedTime => ({ ...time, dungeons: [dungeon] }));
  return [...recorded, ...WING_TIMES].filter((time) => time.dungeons.every((dungeon) => dungeons.has(dungeon)));
};

export { parseRunTime, updateRunTimes };
