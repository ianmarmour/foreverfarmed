// Fills in a spell's text the way the game does. The text of a potion is "Restores $s1 health.", and a player sees
// "Restores 140 to 180 health."
import { readNumber } from '../table.ts';
import { calculateFormula } from './formula.ts';
import { type GameNumbers, type ItemStrength, findRow } from './numbers.ts';
import { type SpellSource, type TokenValue, findTokenValue } from './token.ts';
import { type Words, cleanText, fillWordForms, formatNumber, pickForm, sayString } from './words.ts';

/** The game's numbers, and its texts in one language. */
interface GameData {
  readonly numbers: GameNumbers;
  readonly words: Words;
}

/** The text being filled in. */
interface Draft extends SpellSource {
  readonly text: string;
  /** How many texts this one is inside of. */
  readonly depth: number;
  /** Whether it is part of a formula, which needs plain numbers. */
  readonly isFormula: boolean;
}

/** What a part of the text turns into. */
interface Piece {
  readonly text: string;
  /** Where the text after the part starts. */
  readonly end: number;
  /** The number it wrote, which decides the form of a word after it. */
  readonly amount?: number;
}

/** Fills in one kind of part. It returns null when the client's tables don't have what the part asks for. */
type Filler = (game: GameData, draft: Draft, match: RegExpExecArray, lastAmount: number) => Piece | null;

const DEEPEST = 6;
/** The level that texts about the player are filled in for. */
const PLAYER_LEVEL = 60;
const RANGE_WORDS: Readonly<Record<string, string>> = { en: ' to ', de: ' bis ', es: ' a ', fr: ' à ', pt: ' a ', ru: ' - ', ko: '~', zh: '到', tw: '到' };

/** The place of the bracket that closes the one at `start`, or -1 when nothing does. */
const findClosing = (text: string, start: number, [open, close]: string): number => {
  let depth = 0;
  for (const [offset, character] of text.slice(start).split('').entries()) {
    if (character === open) depth += 1;
    if (character === close) depth -= 1;
    if (depth === 0) return start + offset;
  }
  return -1;
};

/** Writes a duration as spell texts do, such as "10 sec" or "1.5 min". */
const formatDuration = (words: Words, milliseconds: number): string => {
  if (milliseconds < 0) return sayString(words, 'SPELL_DURATION_UNTIL_CANCELLED');
  const units = [['DAYS', 86_400_000], ['HOURS', 3_600_000], ['MIN', 60_000], ['SEC', 1000]] as const;
  const [unit, length] = units.find(([, unitLength]) => milliseconds >= unitLength) ?? ['SEC', 1000];
  const amount = milliseconds / length;
  return sayString(words, Number.isInteger(amount) ? `INT_SPELL_DURATION_${unit}` : `SPELL_DURATION_${unit}`, amount);
};

const writeNumber = ({ words }: GameData, { isFormula }: Draft, value: number, end: number, decimals = 2): Piece => ({
  text: isFormula ? String(value) : formatNumber(words, Math.abs(value), decimals),
  end,
  amount: Math.abs(value),
});

/** Rounds the ends of a range, with a half going up. */
const roundEnd = (value: number): number => Math.floor(value + 0.5001);

const writeRange = (game: GameData, draft: Draft, range: readonly [low: number, high: number], end: number): Piece | null => {
  if (draft.isFormula) return writeNumber(game, draft, range[0], end);
  const [near, far] = range.toSorted((first, second) => Math.abs(first) - Math.abs(second));
  if (near === undefined || far === undefined || near === far) return writeNumber(game, draft, range[0], end);
  const [low, high] = [writeNumber(game, draft, roundEnd(near), end), writeNumber(game, draft, roundEnd(far), end)];
  return roundEnd(near) === roundEnd(far) ? low : { ...high, text: `${low.text}${RANGE_WORDS[game.words.language] ?? ' to '}${high.text}` };
};

/** Writes what a token stands for. A range of zeros means that the client doesn't know it, and no text is better than "0%". */
const writeValue = (game: GameData, draft: Draft, value: TokenValue | null, end: number, scale: (amount: number) => number): Piece | null => {
  if (!value) return null;
  if (value.kind === 'duration') return { text: draft.isFormula ? String(value.milliseconds / 1000) : formatDuration(game.words, value.milliseconds), end };
  if (value.low === 0 && value.high === 0 && !draft.isFormula) return null;
  return writeRange(game, draft, [scale(value.low), scale(value.high)], end);
};

/** Fills in a text that stands inside another. */
const fillInner = (game: GameData, draft: Draft, changes: Partial<Draft> & Pick<Draft, 'text'>, end: number): Piece | null => {
  const text = fillDraft(game, { ...draft, ...changes, depth: draft.depth + 1 });
  return text === null ? null : { text, end };
};

/** `${$m1*2}.1`: a formula, and the number of decimals to show. */
const fillFormula: Filler = (game, draft, { index }) => {
  const end = findClosing(draft.text, index + 1, '{}');
  const formula = end < 0 ? null : fillDraft(game, { ...draft, text: draft.text.slice(index + 2, end), depth: draft.depth + 1, isFormula: true });
  const value = formula === null ? Number.NaN : calculateFormula(formula);
  if (!Number.isFinite(value)) return null;
  const [suffix = '', decimals = '0'] = /^\.(\d)/.exec(draft.text.slice(end + 1)) ?? [];
  return writeNumber(game, draft, value, end + 1 + suffix.length, Number(decimals));
};

/** `$@spelldesc123`: the name or the text of another spell. */
const fillSpell: Filler = (game, draft, { 0: { length }, 1: part, 2: id, index }) => {
  const spellId = Number(id);
  const { spells, spellNames } = game.words;
  if (part === 'name') return { text: spellNames.get(spellId)?.Name_lang ?? '', end: index + length };
  const text = spells.get(spellId)?.[part === 'aura' ? 'AuraDescription_lang' : 'Description_lang'] ?? '';
  return fillInner(game, draft, { text, spellId, isFormula: false }, index + length);
};

/** `$<name>`: a formula that is kept apart from the text. */
const fillVariable: Filler = (game, draft, { 0: { length }, 1: name = '', index }) => {
  const text = game.numbers.spellVariables.get(draft.spellId)?.get(name);
  return text === undefined ? null : fillInner(game, draft, { text }, index + length);
};

/** `$?$pl>=20[text][other]`: a text for players of some levels. */
const fillLevelChoice: Filler = (game, draft, { 0: { length }, 1: operator = '', 2: level, index }) => {
  const { text } = draft;
  const open = index + length - 1;
  const close = findClosing(text, open, '[]');
  const otherClose = text[close + 1] === '[' ? findClosing(text, close + 1, '[]') : close;
  if (close < 0 || otherClose < 0) return null;
  const isMet = operator.startsWith('>') ? PLAYER_LEVEL >= Number(level) : PLAYER_LEVEL < Number(level);
  return fillInner(game, draft, { text: isMet ? text.slice(open + 1, close) : text.slice(close + 2, otherClose) }, otherClose + 1);
};

/**
 * `$?s123[text]?!a456[text][other]`: texts for players with a talent or an aura. The page shows the one for a player with none
 * of them.
 */
const fillPlayerChoice: Filler = (game, draft, { index }) => {
  const { text } = draft;
  let position = index + 2;
  let chosen = '';
  for (;;) {
    const open = text.indexOf('[', position);
    const close = open < 0 ? -1 : findClosing(text, open, '[]');
    if (close < 0) return null;
    if (text[position] === '!' && !chosen) chosen = text.slice(open + 1, close);
    position = close + 1;
    if (text[position] !== '?') break;
    position += 1;
  }
  if (text[position] !== '[') return fillInner(game, draft, { text: chosen }, position);
  const close = findClosing(text, position, '[]');
  return close < 0 ? null : fillInner(game, draft, { text: chosen || text.slice(position + 1, close) }, close + 1);
};

/** `$ec1` and `$ecim`: how much an enchantment gives, and the lowest item level that it goes on. */
const fillEnchantment: Filler = (game, draft, { 0: { length }, 1: part, index }) => {
  const effects = [...(game.numbers.spellEffects.get(draft.spellId)?.values() ?? [])];
  const enchantment = effects.map((effect) => findRow(game.numbers, 'SpellItemEnchantment', readNumber(effect, 'EffectMiscValue_0'))).find((row) => row !== undefined);
  return writeNumber(game, draft, readNumber(enchantment, part === 'im' ? 'ItemLevelMin' : `EffectPointsMin_${Number(part) - 1}`), index + length);
};

/** `$123s2`: a number of the second effect of the spell 123. `$/10;s2` divides it by 10. */
const fillToken: Filler = (game, draft, match) => {
  const { operator, factor = '1', spell, letter = '', effect } = match.groups ?? {};
  const spellId = Number(spell || draft.spellId);
  const value = findTokenValue(game.numbers, { spellId, letter, effectIndex: Math.max(0, Number(effect || 1) - 1), strength: draft.strength });
  return writeValue(game, draft, value, match.index + match[0].length, (amount) => (operator === '/' ? amount / Number(factor) : amount * Number(factor)));
};

const skipPart: Filler = (_game, _draft, { 0: { length }, index }) => ({ text: '', end: index + length });

/** Every kind of part. The first that matches is used. */
const FILLERS: readonly (readonly [pattern: RegExp, fill: Filler])[] = [
  [/[^$]+/y, (_game, _draft, { 0: text, index }) => ({ text, end: index + text.length })],
  [/\$\{/y, fillFormula],
  [/\$@spell(desc|name|aura|tooltip)(\d+)/y, fillSpell],
  [/\$<(\w+)>/y, fillVariable],
  [/\$proccooldown/iy, (game, draft, { 0: { length }, index }) => writeNumber(game, draft, readNumber(findRow(game.numbers, 'SpellAuraOptions', draft.spellId), 'ProcCategoryRecovery') / 1000, index + length)],
  [/\$pl\b/iy, (_game, _draft, { 0: { length }, index }) => ({ text: String(PLAYER_LEVEL), end: index + length })],
  [/\$@spellicon\d+/y, skipPart],
  [/\$(?=\$)/y, skipPart],
  [/\$\?\$pl(>=|>|<=|<)(\d+)\[/iy, fillLevelChoice],
  [/\$\?/y, fillPlayerChoice],
  [/\$l([^:;]*):([^:;]*)(?::([^;]*))?;/iy, (_game, _draft, { 0: { length }, 1: one = '', 2: few = '', 3: many, index }, amount) => ({ text: pickForm(amount, { one, few, many }), end: index + length })],
  [/\$g([^:;]*):[^;]*;/iy, (_game, _draft, { 0: { length }, 1: text = '', index }) => ({ text, end: index + length })],
  [/\$ec(\d|im)/y, fillEnchantment],
  [/\$(?:(?<operator>[/*])(?<factor>-?[\d.]+);)?(?<spell>\d*)(?<letter>[a-z])(?<effect>\d?)/iy, fillToken],
  [/\$/y, (_game, _draft, { index }) => ({ text: '$', end: index + 1 })],
];

const fillPart = (game: GameData, draft: Draft, position: number, lastAmount: number): Piece | null => {
  for (const [pattern, fill] of FILLERS) {
    pattern.lastIndex = position;
    const match = pattern.exec(draft.text);
    if (match) return fill(game, draft, match, lastAmount);
  }
  return null;
};

const fillDraft = (game: GameData, draft: Draft): string | null => {
  if (draft.depth > DEEPEST) return null;
  let filled = '';
  let position = 0;
  let amount = 0;
  while (position < draft.text.length) {
    const piece = fillPart(game, draft, position, amount);
    if (!piece) return null;
    filled += piece.text;
    position = piece.end;
    amount = piece.amount ?? amount;
  }
  return fillWordForms(filled);
};

/** What a spell does when it is on an item of this strength, or nothing when a part of its text can't be filled in. */
const createSpellText = (game: GameData, spellId: number, strength: ItemStrength): string => {
  const text = game.words.spells.get(spellId)?.Description_lang ?? '';
  return cleanText(fillDraft(game, { text, spellId, strength, depth: 0, isFormula: false }) ?? '');
};

export { createSpellText };
export type { GameData };
