// The game's texts in one language, and how the game fills numbers and names into them.
import { type Row, type Tables, getRows, indexRows } from '../table.ts';

/** The client tables with texts. */
const TEXT_TABLES = ['Spell', 'SpellName', 'GlobalStrings', 'ItemSubClass', 'ItemSet', 'SkillLine', 'Faction', 'ChrClasses', 'ItemLimitCategory'] as const;
type TextTable = (typeof TEXT_TABLES)[number];

type RowsById = ReadonlyMap<number, Row>;

/** Everything that tooltips say in one language. */
interface Words {
  /** The page's code of the language, such as `en`. */
  readonly language: string;
  readonly spells: RowsById;
  readonly spellNames: RowsById;
  /** The client's own strings by their tag, such as `ITEM_UNIQUE`. */
  readonly strings: ReadonlyMap<string, string>;
  /** Kinds of item by class and subclass, such as `4:1`. */
  readonly itemKinds: ReadonlyMap<string, Row>;
  readonly itemSets: RowsById;
  readonly skills: RowsById;
  readonly factions: RowsById;
  readonly classes: readonly Row[];
  /** Groups of items that a player can only wear a few of. */
  readonly limits: RowsById;
}

/** The forms of a word after a number. Russian has three, and the other languages have two. */
interface WordForms {
  readonly one: string;
  readonly few: string;
  readonly many: string | undefined;
}

const createWords = (language: string, tables: Tables<TextTable>): Words => ({
  language,
  spells: indexRows(getRows(tables, 'Spell'), 'ID'),
  spellNames: indexRows(getRows(tables, 'SpellName'), 'ID'),
  strings: new Map(getRows(tables, 'GlobalStrings').map(({ BaseTag = '', TagText_lang: text = '' }) => [BaseTag, text])),
  itemKinds: new Map(getRows(tables, 'ItemSubClass').map((row) => [`${row.ClassID}:${row.SubClassID}`, row])),
  itemSets: indexRows(getRows(tables, 'ItemSet'), 'ID'),
  skills: indexRows(getRows(tables, 'SkillLine'), 'ID'),
  factions: indexRows(getRows(tables, 'Faction'), 'ID'),
  classes: getRows(tables, 'ChrClasses'),
  limits: indexRows(getRows(tables, 'ItemLimitCategory'), 'ID'),
});

const pickForm = (amount: number, { one, few, many }: WordForms): string => {
  if (many === undefined) return amount === 1 ? one : few;
  const [lastDigit, lastTwo] = [amount % 10, amount % 100];
  if (lastDigit === 1 && lastTwo !== 11) return one;
  return lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14) ? few : many;
};

/** Turns `3 |4hour:hrs;` into `3 hrs`, and `|3-7(word)`, which asks for a grammatical case, into `word`. */
const fillWordForms = (text: string): string =>
  text
    .replace(/\|3-\d+\(([^)]*)\)/g, '$1')
    .replace(
      /(\d+)([^\d|]*)\|4([^:;]*):([^:;]*)(?::([^;]*))?;/g,
      (_, amount: string, gap: string, one: string, few: string, many: string | undefined) => `${amount}${gap}${pickForm(Number(amount), { one, few, many })}`,
    );

/** A string of the client with its `%s`, `%d`, and `%.1f` filled in, in order or by number (`%2$s`). */
const sayString = ({ strings }: Words, tag: string, ...values: readonly (string | number)[]): string => {
  let used = 0;
  const text = (strings.get(tag) ?? '').replace(/%(?:(\d)\$)?(?:[cds]|\.(\d)f)/g, (_, place: string | undefined, decimals: string | undefined) => {
    const value = values[place ? Number(place) - 1 : used] ?? '';
    if (!place) used += 1;
    return decimals ? Number(value).toFixed(Number(decimals)) : String(value);
  });
  return fillWordForms(text);
};

/** Writes a number with the language's separators, and without zeros at its end. */
const formatNumber = ({ strings }: Words, value: number, decimals = 0): string => {
  const [whole = '', fraction = ''] = value.toFixed(decimals).split('.');
  const digits = fraction.replace(/0+$/, '');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, strings.get('LARGE_NUMBER_SEPERATOR') ?? ',');
  return digits ? `${grouped}${strings.get('DECIMAL_SEPERATOR') ?? '.'}${digits}` : grouped;
};

/** Removes the color codes of the game, and blank lines. */
const cleanText = (text: string): string =>
  text
    .replace(/\|c([0-9a-f]{8}|n\w+:)|\|r/gi, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();

export { TEXT_TABLES, cleanText, createWords, fillWordForms, formatNumber, pickForm, sayString };
export type { TextTable, WordForms, Words };
