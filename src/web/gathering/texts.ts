// What the page says about a gathering loop.
import { findRemountSeconds } from '../../domain/combat.ts';
import { GATHER_SECONDS, type GatherLoop, type GatherSettings, type LoopHour, findSkill } from '../../domain/loop.ts';
import type { AmountRoll, Profession } from '../../schema/gathering.ts';
import { formatCount } from '../text/numbers.ts';
import { formatDuration } from '../text/time.ts';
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

/** How likely each amount of herbs is. */
const describeAmounts = (amounts: AmountRoll): string => {
  const chances = amounts.chances.map((chance, index) => `${amounts.least + index} (${Math.round(chance)}%)`);
  return `A plant gives ${amounts.least} to ${findMost(amounts)} herbs: ${chances.join(', ')}.`;
};

/** What a lap spends its time on. */
const describeLap = ({ rideSeconds, lapSeconds, mobHealthPerLap }: LoopHour, { profession, speed }: GatherSettings): string => {
  const { node, gathering } = WORDS[profession];
  const remount = findRemountSeconds(speed);
  const isHerb = profession === 'herbalism';
  const gather = isHerb ? `${GATHER_SECONDS + remount} s a ${node}` : `${GATHER_SECONDS} s a swing, several swings a ${node}`;
  const mount = isHerb ? `, ${remount} of them to remount` : `, ${remount} s to remount`;
  return [
    `That's ${formatDuration(rideSeconds)} on the line and ${formatDuration(lapSeconds - rideSeconds)} turning off and ${gathering} a lap`,
    mobHealthPerLap >= 1 ? ', fights included' : '',
    ` (${gather}${remount > 0 ? mount : ''}).`,
  ].join('');
};

const describeFights = ({ mobHealthPerLap }: LoopHour, { damagePerSecond }: GatherSettings): string | null => {
  if (mobHealthPerLap < 1) return null;
  return [
    `About ${formatDuration(mobHealthPerLap / damagePerSecond)} of each lap is fighting mobs, ones you ride past and ones by the spots`,
    `(at ${formatCount(damagePerSecond)} DPS); the route rides around their camps where that's quicker.`,
  ].join(' ');
};

/** What becomes of what is picked, and how layer swaps help. */
const describeRespawns = ({ layerSwaps }: LoopHour, settings: GatherSettings): string => {
  const isUnused = settings.layerSwaps > 0 ? "; layer swaps don't pay on a loop this long" : '';
  const swaps = layerSwaps > 0 ? `; each of ${layerSwaps} layer swap${layerSwaps > 1 ? 's' : ''} an hour finds them all back` : isUnused;
  return `A picked ${WORDS[settings.profession].node} comes back about 5 minutes later somewhere in its part of the zone, often out of sight of this loop${swaps}.`;
};

/** How to ride a loop, and how its figures come about. */
const describeLoop = ({ hour }: GatherLoop, settings: GatherSettings, sight: number): string => {
  const { node, spots } = WORDS[settings.profession];
  const isHerb = settings.profession === 'herbalism';
  return [
    `Ride the line and watch the minimap: a ${node} up within ${sight} yards shows there.`,
    'Turn off for those at the marked spots, and ride past the spots with nothing up.',
    describeLap(hour, settings),
    describeFights(hour, settings),
    describeRespawns(hour, settings),
    `Grey dots are ${spots} this loop leaves out.`,
    isHerb ? null : 'Many veins are in caves and mines: the route rides into them.',
    isHerb ? 'Hover a spot to see what can grow there.' : 'Hover a spot to see which veins it can have.',
  ].filter((sentence) => sentence !== null).join(' ');
};

/** The skill that a loop is for, such as `Herbalism 300`. */
const describeSkill = (settings: GatherSettings): string => `${WORDS[settings.profession].skill} ${findSkill(settings)}`;

export { describeAmounts, describeFinds, describeLoop, describeSkill, formatAmount, formatExactLap, formatLap };
