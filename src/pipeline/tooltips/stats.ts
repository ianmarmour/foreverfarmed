// The stats on an item, such as "+10 Stamina" and "+5 Fire Resistance".
import type { TooltipLine } from '../../schema/catalog.ts';
import { type Row, readNumber } from '../table.ts';
import { createLine } from './line.ts';
import { type ItemStrength, SLOT_SHARES, findBudget } from './numbers.ts';
import type { GameData } from './spell-text.ts';
import { type Words, formatNumber, sayString } from './words.ts';

/** How much of a stat an item has. */
interface ItemStat {
  readonly statId: number;
  readonly amount: number;
}

/** Numbers a list of names from `first` on. */
const numberNames = (first: number, names: readonly string[]): readonly (readonly [number, string])[] => names.map((name, index) => [first + index, name]);

const CREATURES = ['HUMANOID', 'ELEMENTAL', 'DEMON', 'UNDEAD', 'DRAGONKIN', 'GIANT', 'BEAST', 'MECHANICAL'];
const WEAPON_SKILLS = ['TWOHANDED_AXES', 'TWOHANDED_MACES', 'TWOHANDED_SWORDS', 'AXES', 'BOWS', 'CROSSBOWS', 'DAGGERS', 'DUAL_WIELD', 'FIST_WEAPONS', 'GUNS', 'MACES', 'POLEARMS', 'STAVES', 'SWORDS', 'THROWN', 'WANDS'];
const PROFESSIONS = ['ALCHEMY', 'BLACKSMITHING', 'ENCHANTING', 'ENGINEERING', 'JEWELCRAFTING', 'LEATHERWORKING', 'HERBALISM', 'MINING', 'SKINNING', 'COOKING', 'FIRST_AID', 'FISHING', 'TAILORING'];
const PENETRATIONS = ['FIRE_PENETRATION', 'NATURE_PENETRATION', 'FROST_PENETRATION', 'SHADOW_PENETRATION', 'ARCANE_PENETRATION'];

/** What the client's strings call each stat. The stats from 83 on are new in WoW Forever. */
const STAT_NAMES: ReadonlyMap<number, string> = new Map([
  ...numberNames(0, ['MANA', 'HEALTH']),
  ...numberNames(3, ['AGILITY', 'STRENGTH', 'INTELLECT', 'SPIRIT', 'STAMINA']),
  ...numberNames(12, ['DEFENSE_SKILL_RATING', 'DODGE_RATING', 'PARRY_RATING', 'BLOCK_RATING']),
  ...numberNames(16, ['HIT_MELEE_RATING', 'HIT_RANGED_RATING', 'HIT_SPELL_RATING', 'CRIT_MELEE_RATING', 'CRIT_RANGED_RATING', 'CRIT_SPELL_RATING']),
  ...numberNames(31, ['HIT_RATING', 'CRIT_RATING']),
  ...numberNames(35, ['RESILIENCE_RATING', 'HASTE_RATING', 'EXPERTISE_RATING', 'ATTACK_POWER', 'RANGED_ATTACK_POWER', 'FERAL_ATTACK_POWER']),
  ...numberNames(41, ['SPELL_HEALING_DONE', 'SPELL_DAMAGE_DONE', 'MANA_REGENERATION', 'ARMOR_PENETRATION_RATING', 'SPELL_POWER', 'HEALTH_REGEN', 'SPELL_PENETRATION', 'BLOCK_VALUE']),
  ...numberNames(50, ['EXTRA_ARMOR']),
  ...numberNames(83, ['PHYSICAL', 'HOLY', 'FIRE', 'NATURE', 'FROST', 'SHADOW', 'ARCANE'].map((school) => `${school}_DAMAGE_DONE`)),
  ...numberNames(90, [...WEAPON_SKILLS, ...PROFESSIONS, ...PENETRATIONS, 'SPELL_RESISTANCE_ALL_SCHOOLS']),
  ...numberNames(125, ['ATTACK_POWER_VS', 'SPELL_DAMAGE_VS'].flatMap((power) => CREATURES.map((creature) => `${power}_${creature}`))),
]);
/** The school of magic that each resistance is against. */
const RESISTANCES: ReadonlyMap<number, number> = new Map([[51, 2], [52, 4], [53, 1], [54, 5], [55, 3], [56, 6]]);
/** Strength, Intellect, Agility, and Stamina stand first. */
const PRIMARY_STATS = [4, 5, 3, 7];
const STAT_PLACES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const listStats = ({ numbers }: GameData, item: Row, strength: ItemStrength): readonly ItemStat[] => {
  const share = SLOT_SHARES[strength.slot] ?? -1;
  if (share < 0) return [];
  const budget = findBudget(numbers, strength, share);
  return STAT_PLACES.map((place) => ({
    statId: readNumber(item, `StatModifier_bonusStat_${place}`),
    amount: Math.round((readNumber(item, `StatPercentEditor_${place}`) * budget) / 10_000),
  })).filter(({ statId, amount }) => statId >= 0 && amount !== 0);
};

/** Primary stats come first, then resistances, and then everything else. */
const rankStat = ({ statId }: ItemStat): number => {
  if (PRIMARY_STATS.includes(statId)) return PRIMARY_STATS.indexOf(statId);
  return RESISTANCES.has(statId) ? PRIMARY_STATS.length : PRIMARY_STATS.length + 1;
};

const describeStat = (words: Words, stat: ItemStat): readonly TooltipLine[] => {
  const { statId, amount } = stat;
  const sign = amount > 0 ? '+' : '-';
  const school = RESISTANCES.get(statId);
  if (school) return createLine('plain', sayString(words, 'ITEM_RESIST_SINGLE', sign, Math.abs(amount), sayString(words, `SPELL_SCHOOL${school}_CAP`)));
  const name = sayString(words, `ITEM_MOD_${STAT_NAMES.get(statId) ?? ''}_SHORT`);
  if (!name) return [];
  const color = PRIMARY_STATS.includes(statId) ? 'plain' : 'effect';
  const signed = `${sign}${formatNumber(words, Math.abs(amount))}`;
  if (words.language === 'ko') return createLine(color, `${name} ${signed}`);
  return createLine(color, words.language === 'tw' ? `${signed}${name}` : `${signed} ${name}`);
};

const describeStats = (game: GameData, item: Row, strength: ItemStrength): readonly TooltipLine[] =>
  listStats(game, item, strength)
    .toSorted((first, second) => rankStat(first) - rankStat(second))
    .flatMap((stat) => describeStat(game.words, stat));

export { describeStats };
