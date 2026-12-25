// Finds the loops of a zone for every combination of the site's settings.
import type { Profession } from '../../schema/gathering.ts';
import type { FallSetting, LoopPath, LoopSummary, ZoneLoops } from '../../schema/loop.ts';
import { type FoundLoop, findLoop } from './search/find-loop.ts';
import type { LoopSettings, ZoneFacts } from './gather-sites.ts';
import type { Tour, WayMemory } from './search/loop-field.ts';

/** The loops of a zone, and their lines in the same order. */
interface FoundLoops extends Omit<ZoneLoops, 'name'> {
  readonly paths: readonly LoopPath[];
}

/** The loop for one combination of settings. */
interface Winner {
  /** The kinds of node that the skill is enough for. */
  readonly nodeIds: readonly number[];
  /** The loop's index in the list, or -1 when there is none. */
  readonly loop: number;
  readonly tour: Tour | null;
}

/** Yards a second: walking, in Travel Form, on a mount, and on an epic mount. */
const SPEEDS = [7, 9.8, 11.2, 14];
/** The fall settings in the order of the paths files. */
const FALLS: readonly FallSetting[] = ['None', 'Half Health', '90% of Health'];
/** The skills where something new can be gathered. */
const SKILLS: Readonly<Record<Profession, readonly number[]>> = {
  herbalism: [150, 200, 225, 250, 275, 300],
  mining: [65, 125, 175, 230, 245, 275, 300],
};
/** Layer swaps in an hour: none, and the most there can be. The site picks the loop that is better for its reader's number. */
const LAYER_SWAPS = [0, 10];

/** Lists the settings in the order that the loop index stores them. */
const listCombinations = (profession: Profession): readonly LoopSettings[] =>
  LAYER_SWAPS.flatMap((layerSwaps) => SPEEDS.flatMap((speed) => FALLS.flatMap((_, fall) => SKILLS[profession].map((skill) => ({ profession, skill, speed, fall, layerSwaps })))));

/** Collects loops. Settings that end on the same loop share it. */
const createLoopBook = () => {
  const [loops, paths]: [LoopSummary[], LoopPath[]] = [[], []];
  const indexes = new Map<string, number>();
  const add = ({ summary, path }: FoundLoop): number => {
    const name = JSON.stringify([summary, path]);
    const index = indexes.get(name) ?? loops.length;
    if (index === loops.length) {
      loops.push(summary);
      paths.push(path);
    }
    indexes.set(name, index);
    return index;
  };
  return { loops, paths, add };
};

/**
 * Finds the loops of a zone. The search for each setting also starts from the loop with no layer swaps and from the one with
 * less skill, because both can be ridden with these settings too.
 */
const findZoneLoops = (facts: ZoneFacts, profession: Profession): FoundLoops => {
  const combinations = listCombinations(profession);
  const skillCount = SKILLS[profession].length;
  const countPerSwaps = combinations.length / LAYER_SWAPS.length;
  const nodeTypes = [...facts.types].filter(([nodeId, type]) => type.profession === profession && facts.zone.sites.some(({ nodeIds }) => nodeIds.includes(nodeId)));
  const book = createLoopBook();
  const memory: WayMemory = new Map();
  const winners: Winner[] = [];
  for (const [index, settings] of combinations.entries()) {
    const nodeIds = nodeTypes.filter(([, { skill }]) => skill <= settings.skill).map(([nodeId]) => nodeId);
    const lessSkilled = index % skillCount === 0 ? undefined : winners[index - 1];
    if (lessSkilled?.nodeIds.length === nodeIds.length) {
      winners.push(lessSkilled);
      continue;
    }
    const withoutSwaps = index < countPerSwaps ? undefined : winners[index % countPerSwaps];
    const found = findLoop(facts, settings, { tours: [withoutSwaps, lessSkilled].flatMap((winner) => (winner?.tour ? [winner.tour] : [])), memory });
    winners.push({ nodeIds, loop: found ? book.add(found) : -1, tour: found?.tour ?? null });
  }
  return { combos: winners.map(({ loop }) => loop), loops: book.loops, paths: book.paths };
};

export { FALLS, LAYER_SWAPS, SKILLS, SPEEDS, findZoneLoops };
export type { FoundLoops };
