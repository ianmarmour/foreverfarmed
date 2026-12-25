// The best loop of every zone with the player's settings.
import { type GatherLoop, type GatherSettings, findBestLoops } from '../../domain/loop.ts';
import type { AmountRoll } from '../../schema/gathering.ts';
import type { LoopIndex } from '../../schema/loop.ts';
import { loadLoopIndex } from '../files/data.ts';
import type { Market } from '../mobs/farms.ts';
import type { Names } from '../text/names.ts';
import { simplifyText } from '../text/search.ts';

/** The best loop of every zone, and what they were worked out from. */
interface GatheringLoops {
  readonly index: LoopIndex;
  readonly settings: GatherSettings;
  /** Best first. */
  readonly loops: readonly GatherLoop[];
}

const calculateLoops = async (market: Promise<Market>, settings: GatherSettings): Promise<GatheringLoops> => {
  const [index, { book }] = await Promise.all([loadLoopIndex(settings.profession), market]);
  const loops = findBestLoops(index, book, settings).toSorted((first, second) => second.copperPerHour - first.copperPerHour);
  return { index, settings, loops };
};

/** The loops whose zone, or one of whose items, has a text in its name. */
const searchLoops = (loops: readonly GatherLoop[], text: string, { findItemName }: Names): readonly GatherLoop[] => {
  const wanted = simplifyText(text);
  return loops.filter(({ name, items }) => simplifyText(name).includes(wanted) || items.some(({ itemId }) => simplifyText(findItemName(itemId)).includes(wanted)));
};

/** How likely each amount is of the items that a loop's nodes give by a roll, by item ID. */
const findAmounts = ({ hour: { loop } }: GatherLoop, { types }: LoopIndex): ReadonlyMap<number, AmountRoll> => {
  const yields = loop.pools.flatMap(({ nodeId }) => types.get(nodeId)?.yields ?? []);
  return new Map(yields.flatMap(({ itemId, amounts }): [number, AmountRoll][] => (amounts ? [[itemId, amounts]] : [])));
};

export { calculateLoops, findAmounts, searchLoops };
export type { GatheringLoops };
