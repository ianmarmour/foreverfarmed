// What a plant or a vein gives. Players recorded their gathers on Wowhead, and the 1.12 game's data covers the few nodes
// that nobody recorded.
//
// How many herbs a pick gives is a roll. It was 1 to 3, each as likely, until Blizzard raised the average by 100% on
// December 17, 2026: https://worldofwarcraft.blizzard.com/en-gb/news/24315281. The picks that players of EG Link recorded
// show how: 2.0 herbs a pick before it (463 picks) and 4.0 since (140 picks), from 2 to 6 at once with the middle ones most
// often. The old roll made twice and added up gives just that, while an even 2 to 6 fits those picks 50 times worse. So a
// pick is the old roll made as many times as the newest versions of the game say. The rare extras in a plant stay as they
// were.
import type { AmountRoll, NodeType, NodeYield } from '../../schema/gathering.ts';
import { roundTo } from '../round.ts';
import type { NodeGathers } from '../sources/eg-link.ts';
import type { RecordedLoot, WowheadRecord } from '../sources/wowhead.ts';

/** An item of a node before the herbs of a pick are rolled. */
interface BaseYield {
  readonly itemId: number;
  /** Percent of gathers that give it. */
  readonly chance: number;
  /** Units that a gather gives on average. */
  readonly units: number;
  readonly least: number;
  readonly most: number;
}

/** The pages that players' gathers come from. */
type RecordedObjects = ReadonlyMap<number, WowheadRecord>;

const BLACK_LOTUS = 13468;
/** Black Lotus follows its own rule below. Death Lotus needs an enchantment, and the page adds it for players who have that. */
const LOTUSES: ReadonlySet<number> = new Set([BLACK_LOTUS, 248822]);
/** The plants that "have a 1-3% chance to also contain 1 bonus Black Lotus" since the change. */
const LOTUS_PLANTS: ReadonlySet<string> = new Set([
  'Gromsblood',
  'Golden Sansam',
  'Dreamfoil',
  'Mountain Silversage',
  'Plaguebloom',
  'Icecap',
  'Black Lotus',
  'Demonsage',
  'Marefoil',
]);
const LOTUS_BONUS = 0.02;
/** The least and the most herbs of one roll. */
const ROLL = { least: 1, most: 3 };
const USUAL_ROLLS = 2;
/** Enough picks to tell the number of rolls by. */
const ENOUGH_PICKS = 100;
/** Items in fewer than this share of the gathers are mistakes. */
const RAREST = 0.001;

/** Whether an item is the herb or the ore that a node is for, and not an extra. */
const isMainItem = ({ itemId, chance }: Pick<NodeYield, 'itemId' | 'chance'>): boolean => chance >= 50 && itemId !== BLACK_LOTUS;

/**
 * What players gathered from a node, or from the one that it is a copy of: an "Ooze Covered Thorium Vein" gives what a "Small
 * Thorium Vein" does.
 */
const findRecordedLoot = (objects: RecordedObjects, objectId: number, name: string): RecordedLoot | null => {
  const own = objects.get(objectId)?.loot;
  if (own) return own;
  const plainName = name.replace('Ooze Covered Thorium', 'Small Thorium').replace('Ooze Covered ', '');
  return [...objects.values()].find((record) => record.loot && record.name === plainName)?.loot ?? null;
};

const listRecordedYields = (loot: RecordedLoot | null): readonly BaseYield[] =>
  [...(loot?.drops ?? [])]
    .filter(([itemId, { seen }]) => !LOTUSES.has(itemId) && loot !== null && seen / loot.total >= RAREST)
    .map(([itemId, { seen, average, most }]) => {
      const share = seen / (loot?.total ?? 1);
      const usual = average ?? 1;
      return { itemId, chance: roundTo(share * 100, 1), units: roundTo(share * usual, 4), least: 2 * usual - most, most };
    })
    .toSorted((first, second) => second.chance - first.chance);

/** The chance of each total when an even roll from `least` to `most` is made several times and added up. */
const rollAmounts = ({ least, most }: Pick<BaseYield, 'least' | 'most'>, rolls: number): AmountRoll => {
  const sides = most - least + 1;
  let chances = [1];
  for (let roll = 0; roll < rolls; roll += 1) {
    const next = Array.from({ length: chances.length + sides - 1 }, () => 0);
    for (const [total, chance] of chances.entries()) {
      for (let side = 0; side < sides; side += 1) next[total + side] = (next[total + side] ?? 0) + chance / sides;
    }
    chances = next;
  }
  return { least: least * rolls, chances: chances.map((chance) => roundTo(chance * 100, 1)) };
};

/** How often the old roll is made for a pick, from the newest picks that players recorded. */
const countRolls = (builds: readonly (readonly NodeGathers[])[], types: ReadonlyMap<number, NodeType>): number => {
  let [picks, herbs, herbsBefore] = [0, 0, 0];
  for (const gathers of builds) {
    if (picks >= ENOUGH_PICKS) break;
    for (const { nodeId, gathers: count, units } of gathers) {
      const type = types.get(nodeId);
      const herb = type?.profession === 'herbalism' ? type.yields.find(isMainItem) : undefined;
      if (!herb) continue;
      picks += count;
      herbs += units.get(herb.itemId) ?? 0;
      herbsBefore += count * herb.units;
    }
  }
  return picks >= ENOUGH_PICKS ? Math.max(1, Math.round(herbs / herbsBefore)) : USUAL_ROLLS;
};

/** The items that the 1.12 game's data has for a plant and that nobody recorded. A page of its own lists every extra. */
const listOldYields = (type: NodeType, recorded: readonly BaseYield[], hasOwnPage: boolean): readonly BaseYield[] =>
  type.yields
    .filter(({ itemId, chance }) => !recorded.some((other) => other.itemId === itemId) && (chance >= 50 || !hasOwnPage))
    .map((old) => ({ ...old, ...(isMainItem(old) ? ROLL : { least: 1, most: 1 }) }));

const addLotus = (yields: readonly NodeYield[]): readonly NodeYield[] => {
  if (!yields.some(({ itemId }) => itemId === BLACK_LOTUS)) return [...yields, { itemId: BLACK_LOTUS, chance: LOTUS_BONUS * 100, units: LOTUS_BONUS, amounts: null }];
  return yields.map((item) => (item.itemId === BLACK_LOTUS ? { ...item, units: roundTo(item.units + LOTUS_BONUS, 3) } : item));
};

/** What a node gives today. `type` has what the 1.12 game's data says. */
const listYields = (type: NodeType, objectId: number, objects: RecordedObjects, rolls: number): readonly NodeYield[] => {
  const recorded = listRecordedYields(findRecordedLoot(objects, objectId, type.name));
  if (type.profession === 'mining') return recorded.length > 0 ? recorded.map(({ itemId, chance, units }) => ({ itemId, chance, units, amounts: null })) : type.yields;
  const yields = [...recorded, ...listOldYields(type, recorded, Boolean(objects.get(objectId)?.loot))]
    .toSorted((first, second) => second.chance - first.chance)
    .map((item): NodeYield => {
      const { itemId, chance, units } = item;
      return isMainItem(item) ? { itemId, chance, units: roundTo(units * rolls, 3), amounts: rollAmounts(item, rolls) } : { itemId, chance, units, amounts: null };
    });
  return LOTUS_PLANTS.has(type.name) ? addLotus(yields) : yields;
};

export { countRolls, listYields, rollAmounts };
export type { RecordedObjects };
