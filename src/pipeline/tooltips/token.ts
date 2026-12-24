// The numbers that a spell's text refers to with tokens, such as `$s1` for the strength of its first effect.
import { type Row, readNumber } from '../table.ts';
import { type GameNumbers, type ItemStrength, type NumberTable, SLOT_SHARES, findBudget, findRow } from './numbers.ts';

/** Which spell a token is about, and on what item. */
interface SpellSource {
  readonly spellId: number;
  readonly strength: ItemStrength;
}

/** One token of a spell's text. */
interface SpellToken extends SpellSource {
  /** What it asks for. Only `m` and `M` differ, as the lowest and the highest value. */
  readonly letter: string;
  /** The place of the spell's effect, from 0. */
  readonly effectIndex: number;
}

/** What a token stands for: a range of numbers, or a time in milliseconds. */
type TokenValue = { readonly kind: 'range'; readonly low: number; readonly high: number } | { readonly kind: 'duration'; readonly milliseconds: number };

/** The auras of eating and drinking. */
const MEALS: ReadonlySet<number> = new Set([84, 85]);
/** Milliseconds between the bites of a meal, and seconds as its text says them. */
const MEAL_PERIOD = 5200;
const MEAL_SECONDS = 5;

/** The tokens that are a column of one of the spell's rows. */
const SPELL_COLUMNS: Readonly<Record<string, readonly [table: NumberTable, column: string]>> = {
  h: ['SpellAuraOptions', 'ProcChance'],
  n: ['SpellAuraOptions', 'ProcCharges'],
  u: ['SpellAuraOptions', 'CumulativeAura'],
  i: ['SpellTargetRestrictions', 'MaxTargets'],
  v: ['SpellTargetRestrictions', 'MaxTargetLevel'],
};
/** The tokens that are a column of the effect they name. */
const EFFECT_COLUMNS: Readonly<Record<string, string>> = {
  x: 'EffectChainTargets',
  e: 'EffectAmplitude',
  f: 'EffectChainAmplitude',
  q: 'EffectMiscValue_0',
  b: 'EffectPointsPerResource',
};

const createRange = (low: number, high = low): TokenValue => ({ kind: 'range', low, high });

const findDuration = (numbers: GameNumbers, spellId: number): number =>
  readNumber(findRow(numbers, 'SpellDuration', readNumber(findRow(numbers, 'SpellMisc', spellId), 'DurationIndex')), 'Duration');

/** The lowest and highest strength of an effect. Some grow with the level of the item. */
const findStrength = (numbers: GameNumbers, effect: Row | undefined, strength: ItemStrength): readonly [low: number, high: number] => {
  const coefficient = readNumber(effect, 'Coefficient');
  const isScaled = coefficient !== 0 && readNumber(effect, 'ScalingClass') < 0;
  const share = Math.max(0, SLOT_SHARES[strength.slot] ?? 0);
  const middle = isScaled ? coefficient * findBudget(numbers, strength, share) : readNumber(effect, 'EffectBasePointsF');
  const spread = readNumber(effect, 'Variance') / 2;
  return [middle * (1 - spread), middle * (1 + spread)];
};

/** How often an effect works during its spell. */
const countPeriods = (numbers: GameNumbers, spellId: number, effect: Row | undefined): number => {
  const duration = findDuration(numbers, spellId);
  if (MEALS.has(readNumber(effect, 'EffectAura'))) return duration / MEAL_PERIOD;
  return Math.max(1, Math.floor(duration / (readNumber(effect, 'EffectAuraPeriod') || 1000)));
};

const findRadius = (numbers: GameNumbers, effect: Row | undefined): number =>
  readNumber(findRow(numbers, 'SpellRadius', readNumber(effect, 'EffectRadiusIndex_1') || readNumber(effect, 'EffectRadiusIndex_0')), 'Radius');

const findRange = (numbers: GameNumbers, spellId: number): number =>
  readNumber(findRow(numbers, 'SpellRange', readNumber(findRow(numbers, 'SpellMisc', spellId), 'RangeIndex')), 'RangeMax_0');

const findPeriodSeconds = (effect: Row | undefined): number =>
  readNumber(effect, 'EffectAuraPeriod') / 1000 || (MEALS.has(readNumber(effect, 'EffectAura')) ? MEAL_SECONDS : 0);

/** What a token stands for, or null when the client's tables don't say. */
const findTokenValue = (numbers: GameNumbers, { spellId, letter, effectIndex, strength }: SpellToken): TokenValue | null => {
  const effect = numbers.spellEffects.get(spellId)?.get(effectIndex);
  const [low, high] = findStrength(numbers, effect, strength);
  const token = letter.toLowerCase();
  const effectColumn = EFFECT_COLUMNS[token];
  if (effectColumn) return createRange(readNumber(effect, effectColumn));
  const [table, column] = SPELL_COLUMNS[token] ?? [];
  if (table && column) return createRange(readNumber(findRow(numbers, table, spellId), column));
  switch (token) {
    case 's':
    case 'w':
      return createRange(low, high);
    case 'm':
      return createRange(letter === 'M' ? high : low);
    case 'o': {
      const periods = countPeriods(numbers, spellId, effect);
      return createRange(Math.floor(low * periods), Math.floor(high * periods));
    }
    case 'd': {
      const milliseconds = findDuration(numbers, spellId);
      return milliseconds === 0 ? null : { kind: 'duration', milliseconds };
    }
    case 't':
      return createRange(findPeriodSeconds(effect));
    case 'a':
      return createRange(findRadius(numbers, effect));
    case 'r':
      return createRange(findRange(numbers, spellId));
    default:
      return null;
  }
};

export { findTokenValue };
export type { SpellSource, SpellToken, TokenValue };
