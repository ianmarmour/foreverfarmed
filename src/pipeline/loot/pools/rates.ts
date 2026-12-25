// How often a mob gives an item. The rate that players recorded in WoW Forever is pulled toward the one of the 1.12 game while
// there are few corpses, so that every rate settles on what the game really does.
import type { Drop } from '../../../schema/mob.ts';
import { roundDigits } from '../../round.ts';
import type { ClassicDrop } from '../../sources/classic.ts';
import type { DropCount } from '../../sources/drop-tables.ts';

/** What is known about an item in a mob's loot. */
interface DropEvidence {
  readonly itemId: number;
  /** Its entry in the 1.12 game's table. */
  readonly classic: ClassicDrop | null;
  /** How often players saw it. */
  readonly seen: DropCount | null;
  /** The corpses that would show it, which is 0 when nobody recorded any. */
  readonly corpses: number;
  /** The part of the mob's kills that leave a corpse. */
  readonly lootShare: number;
  readonly isQuestOnly: boolean;
  /** Whether it is a quest item that no recorder notes. */
  readonly isUnrecorded: boolean;
  /** Its rate over all mobs that gave it, from 0 to 1. */
  readonly usualRate: number;
  /** How many a drop has at most, and in the 1.12 game. */
  readonly stackSize: number;
  readonly classicStack: number;
}

/** A rate to compare with, and how many corpses with that rate the recorded ones are added to. */
interface Expectation {
  readonly rate: number;
  readonly weight: number;
}

/**
 * The 1.12 rate weighs as much as the corpses that it takes for 3 drops, and at least 10. A common item soon follows what
 * players see, and a world drop at 0.01% isn't written off because a few hundred corpses had none.
 */
const CLASSIC_WEIGHT = { drops: 3, least: 10 };
/** The usual rate weighs less: an epic that came up once in 300 corpses isn't a drop at 0.3%. */
const USUAL_WEIGHT = { drops: 1, least: 5 };
const MOST_WEIGHT = 1e6;
/** From this on, the chance that a rate explains what players saw is about 1 in 160,000. */
const CONFLICT = 12;
/** The corpses that make a rate a measured one. */
const ENOUGH_CORPSES = 10;
/** The drops that should have come up before an item counts as unseen. */
const EXPECTED_DROPS = 3;

/** Tells how badly a rate explains a number of drops. It is a limit for the logarithm of the odds against it. */
const measureSurprise = (drops: number, corpses: number, rate: number): number => {
  if (corpses <= 0) return 0;
  const share = drops / corpses;
  const expected = Math.min(Math.max(rate, 1e-9), 1 - 1e-9);
  const compare = (part: number, whole: number): number => (part > 0 ? part * Math.log(part / whole) : 0);
  return corpses * (compare(share, expected) + compare(1 - share, 1 - expected));
};

/** What to expect of an item. A rate that the corpses rule out weighs little: Pitchforks drop at 12%, and not at 1.12's 0.16%. */
const expectRate = ({ classic, seen, corpses, lootShare, usualRate }: DropEvidence): Expectation => {
  const rate = classic ? Math.min(1, classic.chance / lootShare) : usualRate;
  const { drops, least } = classic ? CLASSIC_WEIGHT : USUAL_WEIGHT;
  if (rate <= 0) return { rate, weight: classic ? 0 : least };
  const isRuledOut = measureSurprise(seen?.drops ?? 0, corpses, rate) > CONFLICT;
  return { rate, weight: isRuledOut ? least : Math.max(least, Math.min(MOST_WEIGHT, drops / rate)) };
};

/** How many of an item a drop is on average. */
const estimateStack = ({ classic, seen, stackSize, classicStack }: DropEvidence): number => {
  if (seen && seen.drops >= 1) return Math.min(seen.units / seen.drops, stackSize);
  return Math.min(classic && classic.chance > 0 ? classic.count / classic.chance : classicStack, stackSize);
};

/** Puts what is known about an item together. */
const estimateDrop = (evidence: DropEvidence): Drop => {
  const { itemId, classic, seen, corpses, lootShare, isUnrecorded } = evidence;
  const isQuestOnly = evidence.isQuestOnly && !seen;
  const isCounted = corpses > 0 && !isQuestOnly && !(isUnrecorded && !seen) && (seen !== null || classic !== null);
  const { rate, weight } = expectRate(evidence);
  const chance = isCounted ? lootShare * (((seen?.drops ?? 0) + weight * rate) / (corpses + weight)) * 100 : (classic?.chance ?? 0) * 100;
  return {
    itemId,
    chance: roundDigits(chance),
    units: roundDigits((chance / 100) * estimateStack(evidence)),
    isQuestOnly,
    isRateUnknown: !isCounted && !classic,
    isSkinningMeasured: false,
    isMeasured: isCounted && corpses >= ENOUGH_CORPSES,
    isUnseen: isCounted && classic !== null && !seen && corpses * rate >= EXPECTED_DROPS,
    isRough: isCounted && !classic && corpses < ENOUGH_CORPSES,
  };
};

export { estimateDrop, measureSurprise };
export type { DropEvidence };
