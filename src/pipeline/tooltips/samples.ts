// Small tables of a made-up game client, for the tests of the tooltips.
import { type Row, type Tables, parseTable } from '../table.ts';
import { type GameNumbers, NUMBER_TABLES, type NumberTable, createGameNumbers } from './numbers.ts';
import type { GameData } from './spell-text.ts';
import { TEXT_TABLES, type TextTable, createWords } from './words.ts';

const STRINGS: Readonly<Record<string, string>> = {
  ITEM_BIND_ON_EQUIP: 'Binds when equipped',
  ITEM_BIND_TO_ACCOUNT: 'Binds to account',
  ITEM_UNIQUE: 'Unique',
  ITEM_UNIQUE_MULTIPLE: 'Unique (%d)',
  ITEM_UNIQUE_EQUIPPABLE: 'Unique-Equipped',
  ITEM_LIMIT_CATEGORY: 'Unique: %s (%d)',
  ITEM_STARTS_QUEST: 'This Item Begins a Quest',
  CONTAINER_SLOTS: '%d Slot %s',
  INVTYPE_CHEST: 'Chest',
  INVTYPE_ROBE: 'Chest',
  INVTYPE_CLOAK: 'Back',
  INVTYPE_SHIELD: 'Off Hand',
  INVTYPE_2HWEAPON: 'Two-Hand',
  DAMAGE_TEMPLATE: '%s - %s Damage',
  AMMO_DAMAGE_TEMPLATE: 'Adds %s damage per second',
  DPS_TEMPLATE: '(%s damage per second)',
  SPEED: 'Speed',
  ARMOR_TEMPLATE: '%s Armor',
  SHIELD_BLOCK_TEMPLATE: '%s Block',
  ITEM_RESIST_SINGLE: '%c%d %s Resistance',
  SPELL_SCHOOL2_CAP: 'Fire',
  ITEM_MOD_STAMINA_SHORT: 'Stamina',
  ITEM_MOD_STRENGTH_SHORT: 'Strength',
  ITEM_MOD_ATTACK_POWER_SHORT: 'Attack Power',
  ITEM_CLASSES_ALLOWED: 'Classes: %s',
  ITEM_MIN_LEVEL: 'Requires Level %d',
  ITEM_MIN_SKILL: 'Requires %s (%d)',
  ITEM_REQ_SKILL: 'Requires %s',
  ITEM_REQ_REPUTATION: 'Requires %s - %s',
  FACTION_STANDING_LABEL6: 'Honored',
  ITEM_SPELL_TRIGGER_ONUSE: 'Use:',
  ITEM_SPELL_TRIGGER_ONEQUIP: 'Equip:',
  ITEM_SPELL_TRIGGER_ONPROC: 'Chance on hit:',
  ITEM_COOLDOWN_TOTAL: '(%s Cooldown)',
  HOURS_ABBR: '%d |4Hr:Hrs;',
  MINUTES_ABBR: '%d Min',
  SECONDS_ABBR: '%d Sec',
  ITEM_SET_NAME: '%s (%d/%d)',
  ITEM_SET_BONUS_GRAY: '(%d) Set: %s',
  INT_SPELL_DURATION_SEC: '%d sec',
  INT_SPELL_DURATION_MIN: '%d min',
  SPELL_DURATION_MIN: '%.1f min',
  SPELL_DURATION_UNTIL_CANCELLED: 'until cancelled',
};

const NUMBERS: Readonly<Partial<Record<NumberTable, string>>> = {
  RandPropPoints: 'ID,EpicF_0,SuperiorF_0,GoodF_0\n60,100,80,60',
  ItemArmorTotal: 'ItemLevel,Cloth,Mail\n60,100,300',
  ItemArmorQuality: 'ID,Qualitymod_3\n60,1.1',
  ItemArmorShield: 'ItemLevel,Quality_3\n60,2000',
  ArmorLocation: 'ID,Clothmodifier,Chainmodifier\n5,0.16,0.2\n16,0.08,0',
  ItemDamageTwoHand: 'ItemLevel,Quality_3\n60,40',
  ItemDamageAmmo: 'ItemLevel,Quality_3\n60,17.7',
  ItemEffect: 'ID,LegacySlotIndex,TriggerType,SpellID,CoolDownMSec,CategoryCoolDownMSec\n1,1,1,102,-1,-1\n2,0,0,101,120000,-1\n3,0,6,103,-1,-1',
  ItemXItemEffect: 'ID,ItemEffectID,ItemID\n1,1,500\n2,2,500\n3,3,501',
  ItemSetSpell: 'ID,ItemSetID,SpellID,Threshold\n1,9,102,4\n2,9,101,2',
  SpellEffect: [
    'ID,SpellID,EffectIndex,DifficultyID,EffectBasePointsF,Coefficient,Variance,ScalingClass,EffectAura,EffectAuraPeriod,EffectRadiusIndex_0,EffectMiscValue_0,EffectChainTargets',
    '1,101,0,0,160,0,0.25,0,0,0,0,0,0',
    '2,101,0,1,999,0,0,0,0,0,0,0,0',
    '3,102,0,0,-20,0,0,0,0,0,4,0,3',
    '4,102,1,0,0,0.5,0,-1,3,3000,0,0,0',
    '5,103,0,0,12,0,0,0,84,0,0,0,0',
    '6,104,0,0,0,0,0,0,0,0,0,77,0',
  ].join('\n'),
  SpellMisc: 'ID,SpellID,DifficultyID,DurationIndex,RangeIndex\n1,101,0,1,2\n2,102,0,2,0\n3,103,0,3,0',
  SpellDuration: 'ID,Duration\n1,15000\n2,90000\n3,26000',
  SpellRadius: 'ID,Radius\n4,10',
  SpellRange: 'ID,RangeMax_0\n2,30',
  SpellAuraOptions: 'ID,SpellID,DifficultyID,ProcChance,ProcCategoryRecovery\n1,101,0,5,45000',
  SpellItemEnchantment: 'ID,ItemLevelMin,EffectPointsMin_0\n77,35,8',
  SpellXDescriptionVariables: 'ID,SpellID,SpellDescriptionVariablesID\n1,101,1',
  SpellDescriptionVariables: 'ID,Variables\n1,"$bonus=${$m1*2}\n$other=5"',
};

const TEXTS: Readonly<Partial<Record<TextTable, string>>> = {
  Spell: 'ID,Description_lang,AuraDescription_lang\n101,Restores $s1 health.,Restoring.\n102,Hits up to $x1 targets within $a1 yards for $s2.,\n103,Teaches something.,',
  SpellName: 'ID,Name_lang\n101,Healing Potion',
  ItemSubClass: 'ID,ClassID,SubClassID,DisplayName_lang,DisplayFlags\n1,4,1,Cloth,0\n2,4,6,Shield,1\n3,2,8,Sword,0\n4,1,0,Bag,0',
  ItemSet: 'ID,Name_lang,ItemID_0,ItemID_1,ItemID_2\n9,Vestments of Tests,500,501,0',
  SkillLine: 'ID,DisplayName_lang\n197,Tailoring',
  Faction: 'ID,Name_lang\n576,Timbermaw Hold',
  ChrClasses: 'ID,Name_lang\n1,Warrior\n2,Paladin\n8,Mage',
  ItemLimitCategory: 'ID,Name_lang,Quantity,Flags\n3,Gems,2,0',
};

const createTables = <Name extends string>(names: readonly Name[], texts: Readonly<Partial<Record<Name, string>>>): Map<Name, readonly Row[]> =>
  new Map(names.map((name) => [name, parseTable(texts[name] ?? 'ID')]));

const createSampleTexts = (): Tables<TextTable> => {
  const strings = Object.entries(STRINGS).map(([BaseTag, text]) => ({ BaseTag, TagText_lang: text }));
  return createTables(TEXT_TABLES, TEXTS).set('GlobalStrings', strings);
};

const sampleNumbers: GameNumbers = createGameNumbers(createTables(NUMBER_TABLES, NUMBERS));
const sampleGame: GameData = { numbers: sampleNumbers, words: createWords('en', createSampleTexts()) };

/** The sample game in another language, or with other texts for some spells. */
const createSampleGame = (language: string, spells: Readonly<Record<number, string>> = {}): GameData => {
  const { words, numbers } = sampleGame;
  const rows = Object.entries(spells).map(([spellId, text]): [number, Row] => [Number(spellId), { Description_lang: text }]);
  return { numbers, words: { ...words, language, spells: new Map([...words.spells, ...rows]) } };
};

export { createSampleGame, createSampleTexts, sampleGame };
