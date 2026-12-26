// The best loop of every zone with the player's settings.
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import { type GatherLoop, type GatherSettings, findBestLoops } from '../../domain/loop.ts';
import type { AmountRoll } from '../../schema/gathering.ts';
import type { LoopIndex } from '../../schema/loop.ts';
import { createLoopIndexQuery } from '../files/data.ts';
import { createMarketQuery } from '../mobs/farms.ts';
import type { Names } from '../text/names.ts';
import { simplifyText } from '../text/search.ts';

/** The best loop of every zone, and what they were worked out from. */
interface GatheringLoops {
  readonly index: LoopIndex;
  readonly settings: GatherSettings;
  /** Best first. */
  readonly loops: readonly GatherLoop[];
}

const calculateLoops = async (client: QueryClient, houseKey: string | null, settings: GatherSettings): Promise<GatheringLoops> => {
  const [index, { book }] = await Promise.all([client.query(createLoopIndexQuery(settings.profession)), client.query(createMarketQuery(houseKey))]);
  const loops = findBestLoops(index, book, settings).toSorted((first, second) => second.copperPerHour - first.copperPerHour);
  return { index, settings, loops };
};

/** Creates the query for the best loop of every zone with the prices of an auction house. */
const createLoopsQuery = (houseKey: string | null, settings: GatherSettings) =>
  queryOptions({ queryKey: ['loops', houseKey, settings], queryFn: ({ client }) => calculateLoops(client, houseKey, settings) });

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

export { createLoopsQuery, findAmounts, searchLoops };
export type { GatheringLoops };
