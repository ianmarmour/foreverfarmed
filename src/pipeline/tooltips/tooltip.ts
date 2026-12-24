// Writes an item's tooltip as the game shows it, from the client's own tables.
import type { TooltipLine } from '../../schema/catalog.ts';
import { type Row, readNumber } from '../table.ts';
import { createLine } from './line.ts';
import { type ItemStrength, type NumberTable, findRow } from './numbers.ts';
import { type GameData, createSpellText } from './spell-text.ts';
import { describeStats } from './stats.ts';
import { type Words, cleanText, formatNumber, sayString } from './words.ts';

/** What the client's tables say about one item. */
interface ItemRecord {
  /** Its row in `ItemSparse`. */
  readonly row: Row;
  /** What kind of item it is, such as 4 for armor and 1 for cloth. */
  readonly classId: number;
  readonly subclassId: number;
  /** The text in quotes at the end of the tooltip, or what a recipe teaches. */
  readonly flavor: string;
}

const CLASSES = { weapon: 2, armor: 4, ammunition: 6 };
const SLOTS = { shirt: 4, chest: 5, shield: 14, cloak: 16, twoHand: 17, tabard: 19, robe: 20 };
const BINDINGS = ['', 'ON_PICKUP', 'ON_EQUIP', 'ON_USE', 'QUEST', 'TO_BNETACCOUNT', '', 'TO_ACCOUNT', 'TO_BNETACCOUNT', 'TO_BNETACCOUNT'];
const SLOT_NAMES = [
  '', 'HEAD', 'NECK', 'SHOULDER', 'BODY', 'CHEST', 'WAIST', 'LEGS', 'FEET', 'WRIST', 'HAND', 'FINGER', 'TRINKET', 'WEAPON', 'SHIELD', 'RANGED', 'CLOAK',
  '2HWEAPON', 'BAG', 'TABARD', 'ROBE', 'WEAPONMAINHAND', 'WEAPONOFFHAND', 'HOLDABLE', 'AMMO', 'THROWN', 'RANGEDRIGHT', 'QUIVER', 'RELIC',
];
/** The columns of the armor tables for each kind of armor. */
const ARMOR_COLUMNS: Readonly<Record<number, readonly [total: string, slot: string]>> = {
  1: ['Cloth', 'Clothmodifier'],
  2: ['Leather', 'Leathermodifier'],
  3: ['Mail', 'Chainmodifier'],
  4: ['Plate', 'Platemodifier'],
};
/** The damage tables of the weapons that have one of their own. */
const DAMAGE_TABLES: Readonly<Record<number, NumberTable>> = { 2: 'ItemDamageRanged', 3: 'ItemDamageRanged', 18: 'ItemDamageRanged', 16: 'ItemDamageThrown', 19: 'ItemDamageWand' };
/** The bits of every class in the game. An item for all of them doesn't list them. */
const ALL_CLASSES = 1535;
/** When an effect happens. */
const TRIGGERS = { use: 0, equip: 1, hit: 2, instantUse: 5, learn: 6 };
const SET_PIECES = Array.from({ length: 17 }, (_, piece) => piece);

const hasFlag = (row: Row | undefined, column: string, flag: number): boolean => (readNumber(row, column) & flag) !== 0;

const describeBinding = (words: Words, item: Row): readonly TooltipLine[] => {
  const binding = BINDINGS[readNumber(item, 'Bonding')];
  if (!binding) return [];
  return createLine('plain', sayString(words, `ITEM_BIND_${hasFlag(item, 'Flags_0', 0x8000000) ? 'TO_ACCOUNT' : binding}`));
};

/** How many of the item a player can have or wear. */
const describeLimit = (words: Words, item: Row): readonly TooltipLine[] => {
  const group = words.limits.get(readNumber(item, 'LimitCategory'));
  const most = readNumber(item, 'MaxCount');
  if (group) {
    const tag = hasFlag(group, 'Flags', 1) ? 'ITEM_LIMIT_CATEGORY_MULTIPLE' : 'ITEM_LIMIT_CATEGORY';
    return createLine('plain', sayString(words, tag, group.Name_lang ?? '', readNumber(group, 'Quantity')));
  }
  if (most > 0) return createLine('plain', most === 1 ? sayString(words, 'ITEM_UNIQUE') : sayString(words, 'ITEM_UNIQUE_MULTIPLE', most));
  return hasFlag(item, 'Flags_0', 0x80000) ? createLine('plain', sayString(words, 'ITEM_UNIQUE_EQUIPPABLE')) : [];
};

/** The slot and the kind of an item, or the size of a bag. */
const describeSlot = (words: Words, { row, classId, subclassId }: ItemRecord): readonly TooltipLine[] => {
  const kind = words.itemKinds.get(`${classId}:${subclassId}`);
  const kindName = kind?.DisplayName_lang;
  const size = readNumber(row, 'ContainerSlots');
  if (size > 0) return createLine('plain', sayString(words, 'CONTAINER_SLOTS', size, kindName ?? sayString(words, 'INVTYPE_BAG')));
  const slot = readNumber(row, 'InventoryType');
  const slotName = SLOT_NAMES[slot];
  if (!slotName) return [];
  const hidesKind = slot === SLOTS.cloak || slot === SLOTS.shirt || slot === SLOTS.tabard || hasFlag(kind, 'DisplayFlags', 1);
  return createLine('plain', sayString(words, `INVTYPE_${slotName}`), hidesKind ? '' : kindName);
};

const describeAmmunition = ({ numbers, words }: GameData, { level, quality }: ItemStrength): readonly TooltipLine[] => {
  const damage = readNumber(findRow(numbers, 'ItemDamageAmmo', level), `Quality_${quality}`);
  return damage === 0 ? [] : createLine('plain', sayString(words, 'AMMO_DAMAGE_TEMPLATE', formatNumber(words, Math.floor(damage * 2) / 2, 1)));
};

const describeWeapon = ({ numbers, words }: GameData, { row, subclassId }: ItemRecord, { level, quality, slot }: ItemStrength): readonly TooltipLine[] => {
  const speed = readNumber(row, 'ItemDelay') / 1000;
  const isCaster = hasFlag(row, 'Flags_4', 0x200);
  const [oneHand, twoHand] = isCaster ? (['ItemDamageOneHandCaster', 'ItemDamageTwoHandCaster'] as const) : (['ItemDamageOneHand', 'ItemDamageTwoHand'] as const);
  const table = DAMAGE_TABLES[subclassId] ?? (slot === SLOTS.twoHand ? twoHand : oneHand);
  const average = readNumber(findRow(numbers, table, level), `Quality_${quality}`) * speed;
  if (average <= 0) return [];
  const spread = readNumber(row, 'DmgVariance') / 2;
  const [low, high] = [Math.floor(average * (1 - spread)), Math.floor(average * (1 + spread) + 0.5)];
  const speedText = speed.toFixed(2).replace('.', words.strings.get('DECIMAL_SEPERATOR') ?? '.');
  return [
    ...createLine('plain', sayString(words, 'DAMAGE_TEMPLATE', formatNumber(words, low), formatNumber(words, high)), `${sayString(words, 'SPEED')} ${speedText}`),
    ...createLine('plain', sayString(words, 'DPS_TEMPLATE', formatNumber(words, (low + high) / 2 / speed, 1))),
  ];
};

const findArmor = ({ numbers }: GameData, subclassId: number, { level, quality, slot }: ItemStrength): number => {
  if (slot === SLOTS.shield) return readNumber(findRow(numbers, 'ItemArmorShield', level), `Quality_${quality}`);
  const [totalColumn, slotColumn] = ARMOR_COLUMNS[subclassId] ?? [];
  if (!totalColumn || !slotColumn) return 0;
  const total = readNumber(findRow(numbers, 'ItemArmorTotal', level), totalColumn);
  const qualityShare = readNumber(findRow(numbers, 'ItemArmorQuality', level), `Qualitymod_${quality}`);
  return total * qualityShare * readNumber(findRow(numbers, 'ArmorLocation', slot === SLOTS.robe ? SLOTS.chest : slot), slotColumn);
};

const describeArmor = (game: GameData, { subclassId }: ItemRecord, strength: ItemStrength): readonly TooltipLine[] => {
  const { words } = game;
  const armor = findArmor(game, subclassId, strength);
  if (armor <= 0) return [];
  const block = strength.slot === SLOTS.shield ? sayString(words, 'SHIELD_BLOCK_TEMPLATE', formatNumber(words, Math.floor(armor * 2.5))) : '';
  return [...createLine('plain', sayString(words, 'ARMOR_TEMPLATE', formatNumber(words, Math.floor(armor + 0.5)))), ...createLine('plain', block)];
};

const describeClasses = (words: Words, item: Row): readonly TooltipLine[] => {
  const allowed = readNumber(item, 'AllowableClass');
  if (allowed <= 0 || (allowed & ALL_CLASSES) === ALL_CLASSES) return [];
  const names = words.classes.filter((row) => (allowed & (1 << (readNumber(row, 'ID') - 1))) !== 0).map((row) => row.Name_lang ?? '');
  return createLine('plain', sayString(words, 'ITEM_CLASSES_ALLOWED', names.join(', ')));
};

/** What a player needs to use the item. */
const describeRequirements = (words: Words, item: Row): readonly TooltipLine[] => {
  const level = readNumber(item, 'RequiredLevel');
  const skill = words.skills.get(readNumber(item, 'RequiredSkill'));
  const rank = readNumber(item, 'RequiredSkillRank');
  const ability = words.spellNames.get(readNumber(item, 'RequiredAbility'));
  const faction = words.factions.get(readNumber(item, 'MinFactionID'));
  const skillName = skill?.DisplayName_lang ?? '';
  const standing = sayString(words, `FACTION_STANDING_LABEL${readNumber(item, 'MinReputation') + 1}`);
  return [
    ...describeClasses(words, item),
    ...createLine('plain', level > 1 ? sayString(words, 'ITEM_MIN_LEVEL', level) : ''),
    ...createLine('plain', skill ? sayString(words, rank > 0 ? 'ITEM_MIN_SKILL' : 'ITEM_REQ_SKILL', skillName, rank) : ''),
    ...createLine('plain', ability ? sayString(words, 'ITEM_REQ_SKILL', ability.Name_lang ?? '') : ''),
    ...createLine('plain', faction ? sayString(words, 'ITEM_REQ_REPUTATION', faction.Name_lang ?? '', standing) : ''),
  ];
};

/** How long an effect takes until it can be used again, such as "(2 Min Cooldown)". */
const describeCooldown = ({ numbers, words }: GameData, effect: Row): string => {
  const spell = findRow(numbers, 'SpellCooldowns', readNumber(effect, 'SpellID'));
  const times = [readNumber(effect, 'CoolDownMSec'), readNumber(effect, 'CategoryCoolDownMSec'), readNumber(spell, 'RecoveryTime'), readNumber(spell, 'CategoryRecoveryTime')];
  const seconds = Math.floor(Math.max(...times) / 1000);
  if (seconds < 1) return '';
  const parts = [
    { tag: 'DAYS_ABBR', amount: Math.floor(seconds / 86_400) },
    { tag: 'HOURS_ABBR', amount: Math.floor(seconds / 3600) % 24 },
    { tag: 'MINUTES_ABBR', amount: Math.floor(seconds / 60) % 60 },
    { tag: 'SECONDS_ABBR', amount: seconds % 60 },
  ];
  const text = parts.filter(({ amount }) => amount > 0).map(({ tag, amount }) => sayString(words, tag, amount));
  return sayString(words, 'ITEM_COOLDOWN_TOTAL', text.join(' '));
};

const describeEffect = (game: GameData, effect: Row, strength: ItemStrength): readonly TooltipLine[] => {
  const text = createSpellText(game, readNumber(effect, 'SpellID'), strength);
  if (!text) return [];
  const trigger = readNumber(effect, 'TriggerType');
  const cooldown = trigger === TRIGGERS.use || trigger === TRIGGERS.instantUse ? describeCooldown(game, effect) : '';
  const tags = new Map([[TRIGGERS.equip, 'ONEQUIP'], [TRIGGERS.hit, 'ONPROC']]);
  const when = sayString(game.words, `ITEM_SPELL_TRIGGER_${tags.get(trigger) ?? 'ONUSE'}`);
  return createLine('effect', [when, text, cooldown].filter(Boolean).join(' '));
};

const describeSet = (game: GameData, item: Row, strength: ItemStrength): readonly TooltipLine[] => {
  const { numbers, words } = game;
  const setId = readNumber(item, 'ItemSet');
  const set = words.itemSets.get(setId);
  if (!set) return [];
  const pieces = SET_PIECES.filter((piece) => readNumber(set, `ItemID_${piece}`) !== 0).length;
  const bonuses = (numbers.setBonuses.get(setId) ?? []).flatMap((bonus) => {
    const text = createSpellText(game, readNumber(bonus, 'SpellID'), strength);
    return text ? createLine('gray', sayString(words, 'ITEM_SET_BONUS_GRAY', readNumber(bonus, 'Threshold'), text)) : [];
  });
  return [...createLine('gold', sayString(words, 'ITEM_SET_NAME', set.Name_lang ?? '', 0, pieces)), ...bonuses];
};

/** What the item does. The text of a recipe says what it teaches, in place of its effect. */
const describeUse = (game: GameData, { row, flavor }: ItemRecord, strength: ItemStrength): readonly TooltipLine[] => {
  const effects = game.numbers.itemEffects.get(readNumber(row, 'ID')) ?? [];
  const isTeaching = effects.some((effect) => readNumber(effect, 'TriggerType') === TRIGGERS.learn);
  const text = cleanText(flavor);
  const teaches = isTeaching && text ? `${sayString(game.words, 'ITEM_SPELL_TRIGGER_ONUSE')} ${text}` : '';
  return [
    ...createLine('effect', teaches),
    ...(isTeaching ? [] : effects.flatMap((effect) => describeEffect(game, effect, strength))),
    ...describeSet(game, row, strength),
    ...createLine('gold', flavor && !isTeaching ? `"${text}"` : ''),
  ];
};

/** Every line of an item's tooltip under its name. */
const createTooltip = (game: GameData, item: ItemRecord): readonly TooltipLine[] => {
  const { row, classId } = item;
  const { words } = game;
  const strength = { level: readNumber(row, 'ItemLevel'), quality: readNumber(row, 'OverallQualityID'), slot: readNumber(row, 'InventoryType') };
  return [
    ...describeBinding(words, row),
    ...describeLimit(words, row),
    ...createLine('plain', readNumber(row, 'StartQuestID') ? sayString(words, 'ITEM_STARTS_QUEST') : ''),
    ...describeSlot(words, item),
    ...(classId === CLASSES.ammunition ? describeAmmunition(game, strength) : []),
    ...(classId === CLASSES.weapon ? describeWeapon(game, item, strength) : []),
    ...(classId === CLASSES.armor ? describeArmor(game, item, strength) : []),
    ...describeStats(game, row, strength),
    ...describeRequirements(words, row),
    ...describeUse(game, item, strength),
  ];
};

export { createTooltip };
export type { ItemRecord };
