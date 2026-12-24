// How long groups really take in each dungeon, so that a run's time isn't only worked out: the length of the quicker quarter
// of full runs MetaBot's players recorded with their combat logs (groups that know the place, not a first visit). Read once
// a week, a page at a time; a page that can't be read keeps what it said before.
import path from 'node:path';
import type { DungeonTimes } from '../../shared/types.d.ts';
import { STATE, fetchRetry, logger, readJson, sleep, writeJson } from './util.ts';

const log = logger('run-times');
const PAGES: Record<string, string> = {
  'Ragefire Chasm': 'ragefire-chasm', 'The Deadmines': 'deadmines', 'Wailing Caverns': 'wailing-caverns', 'Shadowfang Keep': 'shadowfang-keep', 'Blackfathom Deeps': 'blackfathom-deeps',
  'The Stockade': 'stormwind-stockade', Gnomeregan: 'gnomeregan', 'Razorfen Kraul': 'razorfen-kraul', 'Razorfen Downs': 'razorfen-downs', Uldaman: 'uldaman', "Zul'Farrak": 'zulfarrak',
  Maraudon: 'maraudon', 'Sunken Temple': 'sunken-temple', Scholomance: 'scholomance', 'Hall of Thanes': 'the-hall-of-thanes', 'Ruins of Lordaeron': 'ruins-of-lordaeron',
  'Excavation Site: Wetlands': 'excavation-site-wetlands', 'City of Dalaran': 'city-of-dalaran', 'The Drowned City': 'the-drowned-city', "Krol'dok Stronghold": 'kroldok-stronghold',
  'Alcaz Prison': 'alcaz-prison', 'Blackmaw Hold': 'blackmaw-hold', "The Shaper's Terrace": 'the-shapers-terrace',
};
// MetaBot has one page for all wings of a dungeon, so these are the middle of the runs of each wing on video that
// wowforever.vi.ki timed (108 of them, December 19, 2026): [minutes, runs, dungeons that share them].
const WINGS: DungeonTimes = [
  [31, 2, ['Dire Maul East']], [34, 2, ['Dire Maul North']], [47, 3, ['Dire Maul West']], [41, 7, ['Stratholme Live']], [35, 11, ['Stratholme Undead']], [53, 7, ['Lower Blackrock Spire']],
  [42, 9, ['Upper Blackrock Spire']], [122, 5, ['Blackrock Depths']], [20, 1, ['Scarlet Monastery Armory']], [22.5, 2, ['Scarlet Monastery Cathedral']],
  [34.5, 1, ['Scarlet Monastery Library', 'Scarlet Monastery Graveyard']], // all four wings took 77 minutes
];
const WEEK = 7 * 24 * 3600e3, PAUSE = 1500, FEW = 20;

/** A page's quicker quarter of full runs, in minutes, and how many full runs it's from; null when it says neither. */
export function readTimes(html: string): [number, number] | null {
  const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const whole = /Median full clear/.test(text), quick = text.match(/Half of runs take (\d+)\s*–\s*(\d+) min/), of = text.match(/Run times use the ([\d,]+) runs/);
  if (!whole || !quick || !of) return null;
  const minutes = +quick[1]!, runs = +of[1]!.replace(/,/g, '');
  return minutes >= 5 && minutes <= 300 && runs >= FEW ? [minutes, runs] : null;
}

export async function runTimes(places: string[]): Promise<DungeonTimes> {
  const file = path.join(STATE, 'dungeons', 'times.json'), was = readJson<{ at: number; times: Record<string, [number, number]> }>(file, { at: 0, times: {} });
  if (Date.now() - was.at > WEEK) {
    let read = 0;
    for (const [place, page] of Object.entries(PAGES)) {
      const res = await fetchRetry(`https://metabot.gg/en/wow-forever/dungeons/${page}`, { signal: AbortSignal.timeout(20000) }, 1).catch(() => null);
      if (res && (res.status === 403 || res.status === 429)) { log(`stopped: HTTP ${res.status}`); break; }
      const got = res?.ok ? readTimes(await res.text()) : null;
      if (got) { was.times[place] = got; read++; } else log(`${place}: nothing read (HTTP ${res?.status ?? 'failed'}), kept as it was`);
      await sleep(PAUSE);
    }
    log(`${read} of ${Object.keys(PAGES).length} pages read`);
    writeJson(file, { at: Date.now(), times: was.times });
  }
  const here = new Set(places);
  return [...Object.entries(was.times).map(([place, [minutes, runs]]): DungeonTimes[number] => [minutes, runs, [place]]), ...WINGS].filter(([, , of]) => of.every((p) => here.has(p)));
}
