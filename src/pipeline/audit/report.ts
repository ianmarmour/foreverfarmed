// Writes what the audit found.
import type { Item } from '../../schema/item.ts';
import type { ClassicMismatch } from './classic-checks.ts';
import { type PublishedLoot, type RateCheck, type RateReport, ENOUGH_CORPSES, describeItem, describeMob } from './rate-checks.ts';

/** How many lines of a list are written. */
const SHOWN = 15;
const MOB_WIDTH = 34;
const ITEM_WIDTH = 44;

const formatPercent = (part: number): string => `${Number((part * 100).toPrecision(3))}%`;

const shorten = (lines: readonly string[]): readonly string[] => (lines.length > SHOWN ? [...lines.slice(0, SHOWN), `  … and ${lines.length - SHOWN} more`] : lines);

const formatCheck = ({ mob, item, expected, seen, drops, corpses }: RateCheck): string =>
  `  ${mob.padEnd(MOB_WIDTH)} ${item.padEnd(ITEM_WIDTH)} ours ${formatPercent(expected).padStart(7)}  seen ${formatPercent(seen).padStart(7)} (${drops}/${corpses})`;

const describeRates = ({ checkedCount, tooHigh, tooLow, missing }: RateReport): readonly string[] => [
  `1. Forever: ${checkedCount} rates on mobs with ${ENOUGH_CORPSES}+ looted corpses`,
  `   ${tooHigh.length} far above what players saw:`,
  ...shorten(tooHigh.map(formatCheck)),
  `   ${tooLow.length} far below what players saw:`,
  ...shorten(tooLow.map(formatCheck)),
  `   ${missing.length} items players saw drop 3+ times that the mob's table leaves out:`,
  ...shorten(missing.map(formatCheck)),
];

/** Lists the recipes at 1% or more that no corpse of WoW Forever confirms. */
const describeRecipes = ({ items, mobs, pools }: PublishedLoot): readonly string[] => {
  const isRecipe = (itemId: number): boolean => items.get(itemId)?.category === 'recipe';
  const recipes = mobs.flatMap((mob) =>
    (pools.get(mob.id)?.drops ?? [])
      .filter(({ itemId, chance, isMeasured }) => chance >= 1 && !isMeasured && isRecipe(itemId))
      .map(({ itemId, chance }) => `  ${describeMob(mob).padEnd(MOB_WIDTH)} ${describeItem(items, itemId).padEnd(ITEM_WIDTH)} ${chance}%`),
  );
  return [`2. ${recipes.length} recipes or patterns at 1%+ without a Forever measurement:`, ...shorten(recipes)];
};

const describeClassic = ({ comparedCount, mismatches }: { readonly comparedCount: number; readonly mismatches: readonly ClassicMismatch[] }, items: ReadonlyMap<number, Item>): readonly string[] => [
  `3. 1.12 extract: ${comparedCount} plain rows compared, ${mismatches.length} off:`,
  ...shorten(mismatches.map(({ creatureId, itemId, percent, chance }) => `  creature ${creatureId} ${describeItem(items, itemId).padEnd(ITEM_WIDTH)} row ${percent}%  extract ${formatPercent(chance)}`)),
];

export { describeClassic, describeRates, describeRecipes };
