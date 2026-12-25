// What the page says about a gathering loop.
import { type GatherSettings, findSkill } from '../../domain/loop.ts';
import type { AmountRoll, Profession } from '../../schema/gathering.ts';
import { formatCount } from '../text/numbers.ts';
import { WORDS } from './words.ts';

/** Fewer nodes than this an hour aren't worth a word. */
const FEW_NODES = 0.5;

/** A number with one more digit below ten. */
const formatAmount = (amount: number): string => (amount < 10 ? String(Number(amount.toFixed(1))) : formatCount(amount));

/** How long a lap is on the board, such as `6 min`. */
const formatLap = (seconds: number): string => (seconds < 59.5 ? `${Math.round(seconds)} s` : `${Math.round(seconds / 60)} min`);

/** How long a lap is in the panel, such as `6.0 min`. */
const formatExactLap = (seconds: number): string => `${seconds < 600 ? (seconds / 60).toFixed(1) : Math.round(seconds / 60)} min`;

const findMost = ({ least, chances }: AmountRoll): number => least + chances.length - 1;

/** Where the units of an item come from, such as `31 plants, 2–6 each`, or null when it is a rare find. */
const describeFinds = (profession: Profession, nodes: number, units: number, amounts: AmountRoll | null): string | null => {
  if (nodes < FEW_NODES) return null;
  const each = amounts ? `, ${amounts.least}–${findMost(amounts)} each` : ` × ${Number((units / nodes).toFixed(1))}`;
  return `${formatAmount(nodes)} ${WORDS[profession].nodes}${each}`;
};

/** The skill that a loop is for, such as `Herbalism 300`. */
const describeSkill = (settings: GatherSettings): string => `${WORDS[settings.profession].skill} ${findSkill(settings)}`;

export { describeFinds, describeSkill, formatAmount, formatExactLap, formatLap };
