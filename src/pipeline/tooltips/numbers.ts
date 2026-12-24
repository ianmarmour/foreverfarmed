// What the game client knows about the strength of items and spells.
import { type Row, type Tables, getRows, groupRows, indexRows, readNumber } from '../table.ts';

/** The client tables with numbers. They are the same in every language. */
const NUMBER_TABLES = [
  'RandPropPoints',
  'ItemArmorTotal',
  'ItemArmorQuality',
  'ItemArmorShield',
  'ArmorLocation',
  'ItemDamageOneHand',
  'ItemDamageOneHandCaster',
  'ItemDamageTwoHand',
  'ItemDamageTwoHandCaster',
  'ItemDamageRanged',
  'ItemDamageThrown',
  'ItemDamageWand',
  'ItemDamageAmmo',
  'ItemEffect',
  'ItemXItemEffect',
  'ItemSetSpell',
  'SpellEffect',
  'SpellMisc',
  'SpellDuration',
  'SpellRadius',
  'SpellRange',
  'SpellAuraOptions',
  'SpellTargetRestrictions',
  'SpellCooldowns',
  'SpellXDescriptionVariables',
  'SpellDescriptionVariables',
  'SpellItemEnchantment',
] as const;
type NumberTable = (typeof NUMBER_TABLES)[number];

type RowsById = ReadonlyMap<number, Row>;

/** What decides how strong an item is. */
interface ItemStrength {
  readonly level: number;
  readonly quality: number;
  /** The number of the slot it goes in. */
  readonly slot: number;
}

/** The numbers behind tooltips. */
interface GameNumbers {
  readonly tables: ReadonlyMap<NumberTable, RowsById>;
  /** The effects of each item, in the order that its tooltip shows them. */
  readonly itemEffects: ReadonlyMap<number, readonly Row[]>;
  /** The bonuses of each item set, by how many pieces they need. */
  readonly setBonuses: ReadonlyMap<number, readonly Row[]>;
  /** The effects of each spell by their place. */
  readonly spellEffects: ReadonlyMap<number, RowsById>;
  /** The formulas that a spell's text refers to by name. */
  readonly spellVariables: ReadonlyMap<number, ReadonlyMap<string, string>>;
}

/** The column that rows are looked up by, where it isn't their ID. */
const KEY_COLUMNS: Readonly<Partial<Record<NumberTable, string>>> = {
  ItemArmorTotal: 'ItemLevel',
  ItemArmorShield: 'ItemLevel',
  ItemDamageOneHand: 'ItemLevel',
  ItemDamageOneHandCaster: 'ItemLevel',
  ItemDamageTwoHand: 'ItemLevel',
  ItemDamageTwoHandCaster: 'ItemLevel',
  ItemDamageRanged: 'ItemLevel',
  ItemDamageThrown: 'ItemLevel',
  ItemDamageWand: 'ItemLevel',
  ItemDamageAmmo: 'ItemLevel',
  SpellMisc: 'SpellID',
  SpellAuraOptions: 'SpellID',
  SpellTargetRestrictions: 'SpellID',
  SpellCooldowns: 'SpellID',
};

/** The share of an item level's stats that each slot gets, as a column of `RandPropPoints`. Slots with -1 get none. */
const SLOT_SHARES: readonly number[] = [-1, 0, 2, 1, 0, 0, 1, 0, 1, 2, 1, 2, 1, 3, 2, 4, 2, 0, -1, -1, 0, 3, 3, 2, -1, 4, 4, -1, 4];

/** Leaves out the rows for other difficulties of a dungeon. */
const keepNormal = (rows: readonly Row[]): readonly Row[] => rows.filter((row) => readNumber(row, 'DifficultyID') === 0);

const sortRows = (rows: readonly Row[], column: string): readonly Row[] => rows.toSorted((first, second) => readNumber(first, column) - readNumber(second, column));

const parseVariables = (text: string): ReadonlyMap<string, string> => new Map([...text.matchAll(/\$(\w+)=(.*)/g)].map(([, name = '', formula = '']) => [name, formula.trim()]));

/** The row of a table for an ID, an item level, or a spell. */
const findRow = ({ tables }: Pick<GameNumbers, 'tables'>, table: NumberTable, key: number): Row | undefined => tables.get(table)?.get(key);

const createGameNumbers = (rows: Tables<NumberTable>): GameNumbers => {
  const tables = new Map(NUMBER_TABLES.map((name) => [name, indexRows(keepNormal(getRows(rows, name)), KEY_COLUMNS[name] ?? 'ID')]));
  const listEffects = (links: readonly Row[]): readonly Row[] => 
    links.map((link) => findRow({ tables }, 'ItemEffect', readNumber(link, 'ItemEffectID'))).filter((effect) => effect !== undefined);
  const findVariables = (link: Row): string => findRow({ tables }, 'SpellDescriptionVariables', readNumber(link, 'SpellDescriptionVariablesID'))?.Variables ?? '';
  const effectsOfItem = groupRows(getRows(rows, 'ItemXItemEffect'), 'ItemID');
  const bonusesOfSet = groupRows(getRows(rows, 'ItemSetSpell'), 'ItemSetID');
  const effectsOfSpell = groupRows(keepNormal(getRows(rows, 'SpellEffect')), 'SpellID');
  return {
    tables,
    itemEffects: new Map([...effectsOfItem].map(([itemId, links]) => [itemId, sortRows(listEffects(links), 'LegacySlotIndex')])),
    setBonuses: new Map([...bonusesOfSet].map(([setId, bonuses]) => [setId, sortRows(bonuses, 'Threshold')])),
    spellEffects: new Map([...effectsOfSpell].map(([spellId, effects]) => [spellId, indexRows(effects, 'EffectIndex')])),
    spellVariables: new Map(getRows(rows, 'SpellXDescriptionVariables').map((link) => [readNumber(link, 'SpellID'), parseVariables(findVariables(link))])),
  };
};

const findQualityColumn = (quality: number): string => {
  if (quality >= 4) return 'EpicF';
  return quality === 3 ? 'SuperiorF' : 'GoodF';
};

/** The most of one stat that an item of this level and quality can have, for one of the shares in `SLOT_SHARES`. */
const findBudget = (numbers: GameNumbers, { level, quality }: ItemStrength, share: number): number =>
  readNumber(findRow(numbers, 'RandPropPoints', level), `${findQualityColumn(quality)}_${share}`);

export { NUMBER_TABLES, SLOT_SHARES, createGameNumbers, findBudget, findRow };
export type { GameNumbers, ItemStrength, NumberTable };
