// An item's in-game tooltip, worked out from the game client's own tables the way the client does it: stats from the
// item level's budget, armor and damage from their tables, and the spells' texts with their numbers filled in.
import type { Tips } from '../../shared/types.d.ts';
import type { CsvRow } from './sources.ts';

/** Tables with the numbers (one language is enough) and tables with texts (read once a language). */
export const NUMBER_TABLES = ['RandPropPoints', 'ItemArmorTotal', 'ItemArmorQuality', 'ItemArmorShield', 'ArmorLocation', 'ItemDamageOneHand', 'ItemDamageOneHandCaster', 'ItemDamageTwoHand',
  'ItemDamageTwoHandCaster', 'ItemDamageRanged', 'ItemDamageThrown', 'ItemDamageWand', 'ItemDamageAmmo', 'ItemEffect', 'ItemXItemEffect', 'ItemSetSpell', 'SpellEffect', 'SpellMisc', 'SpellDuration',
  'SpellRadius', 'SpellRange', 'SpellAuraOptions', 'SpellTargetRestrictions', 'SpellCooldowns', 'SpellXDescriptionVariables', 'SpellDescriptionVariables', 'SpellItemEnchantment'] as const;
export const TEXT_TABLES = ['Spell', 'SpellName', 'GlobalStrings', 'ItemSubClass', 'ItemSet', 'SkillLine', 'Faction', 'ChrClasses', 'ChrRaces', 'ItemLimitCategory'] as const;
export type NumberTable = (typeof NUMBER_TABLES)[number];
export type TextTable = (typeof TEXT_TABLES)[number];
type Line = Tips[string][number];
type Table = Map<number, CsvRow>;

const n = (r: CsvRow | undefined, col: string): number => Number(r?.[col] ?? 0) || 0;
const byCol = (rows: CsvRow[], col: string): Table => new Map(rows.map((r) => [n(r, col), r] as const));
function listBy(rows: CsvRow[], col: string): Map<number, CsvRow[]> {
  const m = new Map<number, CsvRow[]>();
  for (const r of rows) { const k = n(r, col), l = m.get(k); if (l) l.push(r); else m.set(k, [r]); }
  return m;
}

// ItemSparse's stat ids -> the client's string for each; resistances are 51 to 56.
const STAT: Record<number, string> = {
  0: 'MANA', 1: 'HEALTH', 3: 'AGILITY', 4: 'STRENGTH', 5: 'INTELLECT', 6: 'SPIRIT', 7: 'STAMINA', 12: 'DEFENSE_SKILL_RATING', 13: 'DODGE_RATING', 14: 'PARRY_RATING', 15: 'BLOCK_RATING',
  16: 'HIT_MELEE_RATING', 17: 'HIT_RANGED_RATING', 18: 'HIT_SPELL_RATING', 19: 'CRIT_MELEE_RATING', 20: 'CRIT_RANGED_RATING', 21: 'CRIT_SPELL_RATING', 31: 'HIT_RATING', 32: 'CRIT_RATING',
  35: 'RESILIENCE_RATING', 36: 'HASTE_RATING', 37: 'EXPERTISE_RATING', 38: 'ATTACK_POWER', 39: 'RANGED_ATTACK_POWER', 40: 'FERAL_ATTACK_POWER', 41: 'SPELL_HEALING_DONE', 42: 'SPELL_DAMAGE_DONE', 43: 'MANA_REGENERATION',
  44: 'ARMOR_PENETRATION_RATING', 45: 'SPELL_POWER', 46: 'HEALTH_REGEN', 47: 'SPELL_PENETRATION', 48: 'BLOCK_VALUE', 50: 'EXTRA_ARMOR',
};
// Forever's own, from 83 on, in the order of the client's strings for them.
['PHYSICAL', 'HOLY', 'FIRE', 'NATURE', 'FROST', 'SHADOW', 'ARCANE'].forEach((x, i) => { STAT[83 + i] = `${x}_DAMAGE_DONE`; });
['TWOHANDED_AXES', 'TWOHANDED_MACES', 'TWOHANDED_SWORDS', 'AXES', 'BOWS', 'CROSSBOWS', 'DAGGERS', 'DUAL_WIELD', 'FIST_WEAPONS', 'GUNS', 'MACES', 'POLEARMS', 'STAVES', 'SWORDS', 'THROWN', 'WANDS', 'ALCHEMY', 'BLACKSMITHING',
  'ENCHANTING', 'ENGINEERING', 'JEWELCRAFTING', 'LEATHERWORKING', 'HERBALISM', 'MINING', 'SKINNING', 'COOKING', 'FIRST_AID', 'FISHING', 'TAILORING', 'FIRE_PENETRATION', 'NATURE_PENETRATION', 'FROST_PENETRATION',
  'SHADOW_PENETRATION', 'ARCANE_PENETRATION', 'SPELL_RESISTANCE_ALL_SCHOOLS'].forEach((x, i) => { STAT[90 + i] = x; });
['ATTACK_POWER_VS', 'SPELL_DAMAGE_VS'].forEach((x, i) => ['HUMANOID', 'ELEMENTAL', 'DEMON', 'UNDEAD', 'DRAGONKIN', 'GIANT', 'BEAST', 'MECHANICAL'].forEach((y, j) => { STAT[125 + i * 8 + j] = `${x}_${y}`; }));
const RESIST: Record<number, number> = { 51: 2, 52: 4, 53: 1, 54: 5, 55: 3, 56: 6 };
const PRIMARY = [4, 5, 3, 7]; // shown first and white
const SLOT = ['', 'HEAD', 'NECK', 'SHOULDER', 'BODY', 'CHEST', 'WAIST', 'LEGS', 'FEET', 'WRIST', 'HAND', 'FINGER', 'TRINKET', 'WEAPON', 'SHIELD', 'RANGED', 'CLOAK', '2HWEAPON', 'BAG', 'TABARD', 'ROBE', 'WEAPONMAINHAND',
  'WEAPONOFFHAND', 'HOLDABLE', 'AMMO', 'THROWN', 'RANGEDRIGHT', 'QUIVER', 'RELIC'];
/** The share of an item level's stats a slot gets (RandPropPoints' five columns). */
const BUDGET = [-1, 0, 2, 1, 0, 0, 1, 0, 1, 2, 1, 2, 1, 3, 2, 4, 2, 0, -1, -1, 0, 3, 3, 2, -1, 4, 4, -1, 4];

/** What the client knows about items, their stats and spells. */
export class Numbers {
  readonly budget: Table; readonly armorTotal: Table; readonly armorQuality: Table; readonly shield: Table; readonly armorSlot: Table; readonly damage: Record<string, Table>;
  readonly setSpells: Map<number, CsvRow[]>; readonly effectsOf: Map<number, CsvRow[]>; readonly spellEffects: Map<number, Table>; readonly misc: Table; readonly duration: Table; readonly radius: Table;
  readonly range: Table; readonly aura: Table; readonly targets: Table; readonly cooldown: Table; readonly enchants: Table; readonly variables: Map<number, Map<string, string>>;
  constructor(t: Record<NumberTable, CsvRow[]>) {
    this.budget = byCol(t.RandPropPoints, 'ID');
    this.armorTotal = byCol(t.ItemArmorTotal, 'ItemLevel');
    this.armorQuality = byCol(t.ItemArmorQuality, 'ID');
    this.shield = byCol(t.ItemArmorShield, 'ItemLevel');
    this.armorSlot = byCol(t.ArmorLocation, 'ID');
    this.damage = Object.fromEntries((['OneHand', 'OneHandCaster', 'TwoHand', 'TwoHandCaster', 'Ranged', 'Thrown', 'Wand', 'Ammo'] as const).map((k) => [k, byCol(t[`ItemDamage${k}`], 'ItemLevel')]));
    this.setSpells = listBy(t.ItemSetSpell, 'ItemSetID');
    const effects = byCol(t.ItemEffect, 'ID');
    this.effectsOf = new Map();
    for (const [id, l] of listBy(t.ItemXItemEffect, 'ItemID')) this.effectsOf.set(id, l.map((x) => effects.get(n(x, 'ItemEffectID'))).filter((e) => e !== undefined).sort((a, b) => n(a, 'LegacySlotIndex') - n(b, 'LegacySlotIndex')));
    const base = (rows: CsvRow[]): CsvRow[] => rows.filter((r) => !n(r, 'DifficultyID'));
    this.spellEffects = new Map([...listBy(base(t.SpellEffect), 'SpellID')].map(([id, l]) => [id, byCol(l, 'EffectIndex')]));
    this.misc = byCol(base(t.SpellMisc), 'SpellID');
    this.duration = byCol(t.SpellDuration, 'ID');
    this.radius = byCol(t.SpellRadius, 'ID');
    this.range = byCol(t.SpellRange, 'ID');
    this.aura = byCol(base(t.SpellAuraOptions), 'SpellID');
    this.targets = byCol(base(t.SpellTargetRestrictions), 'SpellID');
    this.enchants = byCol(t.SpellItemEnchantment, 'ID');
    this.cooldown = byCol(base(t.SpellCooldowns), 'SpellID');
    const texts = byCol(t.SpellDescriptionVariables, 'ID');
    this.variables = new Map(t.SpellXDescriptionVariables.map((r) => [n(r, 'SpellID'), new Map([...(texts.get(n(r, 'SpellDescriptionVariablesID'))?.Variables ?? '').matchAll(/\$(\w+)=(.*)/g)].map((m) => [m[1]!, m[2]!.trim()]))]));
  }
}

const clean = (s: string): string => s.replace(/\|c([0-9a-f]{8}|n\w+:)|\|r/gi, '').replace(/\r\n?/g, '\n').replace(/\n{2,}/g, '\n').trim();

/** One language's texts. */
export class Words {
  readonly spell; readonly spellName; readonly strings; readonly sub; readonly set; readonly skill; readonly faction; readonly classes; readonly races; readonly limit;
  readonly lang: string;
  constructor(lang: string, t: Record<TextTable, CsvRow[]>) {
    this.lang = lang;
    this.spell = byCol(t.Spell, 'ID');
    this.spellName = byCol(t.SpellName, 'ID');
    this.strings = new Map(t.GlobalStrings.map((r) => [r.BaseTag!, r.TagText_lang!]));
    this.sub = new Map(t.ItemSubClass.map((r) => [`${r.ClassID}:${r.SubClassID}`, r]));
    this.set = byCol(t.ItemSet, 'ID');
    this.skill = byCol(t.SkillLine, 'ID');
    this.faction = byCol(t.Faction, 'ID');
    this.classes = t.ChrClasses;
    this.races = t.ChrRaces;
    this.limit = byCol(t.ItemLimitCategory, 'ID');
  }
  /** A client string with its %s and %d filled in, in order or by number (%2$s). */
  say(tag: string, ...args: (string | number)[]): string {
    let i = 0;
    return plural((this.strings.get(tag) ?? '').replace(/%(?:(\d)\$)?(c|d|s|\.(\d)f)/g, (_, at: string | undefined, _k, dec: string | undefined) => {
      const v = args[at ? +at - 1 : i++] ?? '';
      return dec ? Number(v).toFixed(+dec) : String(v);
    }));
  }
  number(v: number, decimals = 0): string {
    const s = v.toFixed(decimals).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''), [int = '', dec] = s.split('.');
    return int.replace(/\B(?=(\d{3})+$)/g, this.strings.get('LARGE_NUMBER_SEPERATOR') ?? ',') + (dec ? (this.strings.get('DECIMAL_SEPERATOR') ?? '.') + dec : '');
  }
}

/** "3 |4hour:hrs;" -> "3 hrs": the client picks by the number before it (Russian has three forms; |3-7(x) is x in a case). */
function plural(s: string): string {
  return s.replace(/\|3-\d+\(([^)]*)\)/g, '$1').replace(/(\d+)([^\d|]*)\|4([^:;]*):([^:;]*)(?::([^;]*))?;/g, (_, num: string, gap: string, one: string, few: string, many: string | undefined) => `${num}${gap}${form(+num, one, few, many)}`);
}
function form(v: number, one: string, few: string, many?: string): string {
  if (many === undefined) return v === 1 ? one : few;
  const d = v % 10, h = v % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}

/** The value of a spell text's ${...}: numbers, + - * /, brackets and the few functions the client has. */
function calc(src: string): number {
  const s = src.replace(/\s+/g, '');
  let i = 0;
  const atom = (): number => {
    if (s[i] === '-') { i++; return -atom(); }
    if (s[i] === '+') { i++; return atom(); }
    if (s[i] === '(') { i++; const v = sum(); if (s[i] === ')') i++; return v; }
    const f = /^\$?(max|min|floor|ceil|abs|cond|gt|gte|lt|lte|eq)\(/i.exec(s.slice(i));
    if (f) {
      i += f[0].length;
      const a: number[] = [sum()];
      while (s[i] === ',') { i++; a.push(sum()); }
      if (s[i] === ')') i++;
      const [x = 0, y = 0, z = 0] = a;
      switch (f[1]!.toLowerCase()) {
        case 'max': return Math.max(x, y); case 'min': return Math.min(x, y); case 'floor': return Math.floor(x); case 'ceil': return Math.ceil(x); case 'abs': return Math.abs(x);
        case 'cond': return x ? y : z; case 'gt': return +(x > y); case 'gte': return +(x >= y); case 'lt': return +(x < y); case 'lte': return +(x <= y); default: return +(x === y);
      }
    }
    const m = /^\d*\.?\d+/.exec(s.slice(i));
    if (!m) { i++; return NaN; }
    i += m[0].length;
    return +m[0];
  };
  const product = (): number => { let v = atom(); while (s[i] === '*' || s[i] === '/') { const op = s[i++], b = atom(); v = op === '*' ? v * b : v / b; } return v; };
  const sum = (): number => { let v = product(); while (s[i] === '+' || s[i] === '-') { const op = s[i++], b = product(); v = op === '+' ? v + b : v - b; } return v; };
  return sum();
}

export class Tooltips {
  readonly #n: Numbers; readonly #w: Words;
  constructor(numbers: Numbers, words: Words) { this.#n = numbers; this.#w = words; }

  /** A spell effect's lowest and highest value. */
  #points(spell: number, index: number, level: number, quality: number, slot: number): [number, number] {
    const e = this.#n.spellEffects.get(spell)?.get(index);
    let v = n(e, 'EffectBasePointsF');
    const k = n(e, 'Coefficient'), spread = n(e, 'Variance') / 2;
    if (k && n(e, 'ScalingClass') < 0) v = k * this.budgetOf(level, quality, Math.max(0, BUDGET[slot] ?? 0)); // grows with the item's level
    return [v * (1 - spread), v * (1 + spread)];
  }
  budgetOf(level: number, quality: number, group: number): number {
    return n(this.#n.budget.get(level), `${quality >= 4 ? 'Epic' : quality === 3 ? 'Superior' : 'Good'}F_${group}`);
  }
  #ms(spell: number): number { const d = this.#n.duration.get(n(this.#n.misc.get(spell), 'DurationIndex')); return n(d, 'Duration'); }
  /** "10 sec", "1.5 min", as spell texts say durations. */
  #time(ms: number): string {
    const w = this.#w;
    if (ms < 0) return w.say('SPELL_DURATION_UNTIL_CANCELLED');
    const s = ms / 1000, [tag, v] = s < 60 ? ['SEC', s] as const : s < 3600 ? ['MIN', s / 60] as const : s < 86400 ? ['HOURS', s / 3600] as const : ['DAYS', s / 86400] as const;
    return Number.isInteger(v) ? w.say(`INT_SPELL_DURATION_${tag}`, v) : w.say(`SPELL_DURATION_${tag}`, v);
  }

  /** One $token's value: [low, high] numbers, or a text (durations). */
  #token(spell: number, letter: string, index: number, at: At): [number, number] | string | null {
    const i = Math.max(0, index - 1), e = this.#n.spellEffects.get(spell)?.get(i);
    const same = (v: number): [number, number] => [v, v];
    const [lo, hi] = this.#points(spell, i, at.level, at.quality, at.slot);
    switch (letter.toLowerCase()) {
      case 's': case 'w': return [lo, hi];
      case 'm': return same(letter === 'M' ? hi : lo);
      case 'o': { // over its whole time; eating and drinking (84, 85) count by 5.2 seconds
        const food = n(e, 'EffectAura') === 84 || n(e, 'EffectAura') === 85, times = food ? this.#ms(spell) / 5200 : Math.max(1, Math.floor(this.#ms(spell) / (n(e, 'EffectAuraPeriod') || 1000)));
        return [Math.floor(lo * times), Math.floor(hi * times)];
      }
      case 'd': { const ms = this.#ms(spell); return ms ? this.#time(ms) : null; }
      case 't': return same(n(e, 'EffectAuraPeriod') / 1000 || (n(e, 'EffectAura') === 84 || n(e, 'EffectAura') === 85 ? 5 : 0));
      case 'a': return same(n(this.#n.radius.get(n(e, 'EffectRadiusIndex_1') || n(e, 'EffectRadiusIndex_0')), 'Radius'));
      case 'r': return same(n(this.#n.range.get(n(this.#n.misc.get(spell), 'RangeIndex')), 'RangeMax_0'));
      case 'h': return same(n(this.#n.aura.get(spell), 'ProcChance'));
      case 'n': return same(n(this.#n.aura.get(spell), 'ProcCharges'));
      case 'u': return same(n(this.#n.aura.get(spell), 'CumulativeAura'));
      case 'i': return same(n(this.#n.targets.get(spell), 'MaxTargets'));
      case 'v': return same(n(this.#n.targets.get(spell), 'MaxTargetLevel'));
      case 'x': return same(n(e, 'EffectChainTargets'));
      case 'e': return same(n(e, 'EffectAmplitude'));
      case 'f': return same(n(e, 'EffectChainAmplitude'));
      case 'q': return same(n(e, 'EffectMiscValue_0'));
      case 'b': return same(n(e, 'EffectPointsPerResource'));
      default: return null;
    }
  }

  /** A spell's text with its numbers in it; '' if something in it can't be worked out. */
  spellText(spell: number, at: At): string {
    const text = this.#w.spell.get(spell)?.Description_lang ?? '';
    try { return clean(this.#fill(text, spell, at, 0)); } catch { return ''; }
  }
  #fill(text: string, spell: number, at: At, depth: number, raw = false): string {
    if (depth > 6) throw new Error('nested too deep');
    const w = this.#w;
    let out = '', i = 0, last = 0;
    const number = (v: number, dec = 2): string => { last = Math.abs(v); return raw ? String(v) : w.number(Math.abs(v), dec); };
    const put = (v: [number, number] | string | null, op?: string, by = 1): string => {
      if (v === null) throw new Error('unknown token');
      if (v[0] === 0 && v[1] === 0 && !raw) throw new Error('no such number'); // the client's tables don't have it: better no line than "0%"
      if (typeof v === 'string') return raw ? String(this.#ms(spell) / 1000) : v;
      let [lo, hi] = op === '/' ? [v[0] / by, v[1] / by] : op === '*' ? [v[0] * by, v[1] * by] : v;
      if (raw) return String(lo);
      if (Math.abs(lo) > Math.abs(hi)) [lo, hi] = [hi, lo];
      if (lo !== hi) { lo = Math.floor(lo + 0.5001); hi = Math.floor(hi + 0.5001); }
      return lo === hi ? number(lo) : `${number(lo)}${TO[w.lang] ?? ' to '}${number(hi)}`;
    };
    /** The end of the bracket that opens at p. */
    const close = (p: number, a: string, b: string): number => { let d = 0; for (let q = p; q < text.length; q++) { if (text[q] === a) d++; else if (text[q] === b && !--d) return q; } throw new Error('open bracket'); };
    while (i < text.length) {
      if (text[i] !== '$') { out += text[i++]; continue; }
      const rest = text.slice(i);
      let m: RegExpExecArray | null;
      if (rest[1] === '{') {
        const end = close(i + 1, '{', '}'), dec = /^\.(\d)/.exec(text.slice(end + 1));
        const v = calc(this.#fill(text.slice(i + 2, end), spell, at, depth + 1, true));
        if (!Number.isFinite(v)) throw new Error('not a number');
        out += number(v, dec ? +dec[1]! : 0);
        i = end + 1 + (dec ? 2 : 0);
      } else if ((m = /^\$@spell(desc|name|aura|tooltip)(\d+)/.exec(rest))) {
        const id = +m[2]!;
        out += m[1] === 'name' ? w.spellName.get(id)?.Name_lang ?? '' : this.#fill((m[1] === 'aura' ? w.spell.get(id)?.AuraDescription_lang : w.spell.get(id)?.Description_lang) ?? '', id, at, depth + 1);
        i += m[0].length;
      } else if ((m = /^\$<(\w+)>/.exec(rest))) {
        const v = this.#n.variables.get(spell)?.get(m[1]!);
        if (v === undefined) throw new Error('unknown variable');
        out += this.#fill(v, spell, at, depth + 1, raw);
        i += m[0].length;
      } else if ((m = /^\$proccooldown/i.exec(rest))) { out += number(n(this.#n.aura.get(spell), 'ProcCategoryRecovery') / 1000); i += m[0].length; }
      else if ((m = /^\$(pl)\b/i.exec(rest))) { out += '60'; i += m[0].length; }
      else if ((m = /^\$@spellicon\d+/.exec(rest))) i += m[0].length;
      else if (rest.startsWith('$$')) i++;
      else if ((m = /^\$\?\$pl(>=|>|<=|<)(\d+)\[/i.exec(rest))) { // by the player's level: 60
        const a = i + m[0].length - 1, b = close(a, '[', ']'), c = text[b + 1] === '[' ? close(b + 1, '[', ']') : b, at60 = m[1]!.startsWith('>') ? 60 >= +m[2]! : 60 < +m[2]!;
        out += this.#fill(at60 ? text.slice(a + 1, b) : text.slice(b + 2, c), spell, at, depth + 1, raw);
        i = c + 1;
      } else if (rest[1] === '?') { // conditions are about the player (a talent, an aura): the text for none of them
        let p = i + 2, other = '';
        for (;;) {
          const open = text.indexOf('[', p);
          if (open < 0) throw new Error('condition');
          const end = close(open, '[', ']'), negated = text[p] === '!';
          if (negated && !other) other = text.slice(open + 1, end);
          p = end + 1;
          if (text[p] === '?') { p++; continue; }
          if (text[p] === '[') { const e2 = close(p, '[', ']'); if (!other) other = text.slice(p + 1, e2); p = e2 + 1; }
          break;
        }
        out += this.#fill(other, spell, at, depth + 1, raw);
        i = p;
      } else if ((m = /^\$[lL]([^:;]*):([^:;]*)(?::([^;]*))?;/.exec(rest))) { out += form(last, m[1]!, m[2]!, m[3]); i += m[0].length; }
      else if ((m = /^\$[gG]([^:;]*):([^;]*);/.exec(rest))) { out += m[1]!; i += m[0].length; }
      else if ((m = /^\$ec(\d|im)/.exec(rest))) { // of the enchantment it gives: how much, and to items of what level
        const ench = [...(this.#n.spellEffects.get(spell)?.values() ?? [])].map((e) => this.#n.enchants.get(n(e, 'EffectMiscValue_0'))).find(Boolean);
        out += number(m[1] === 'im' ? n(ench, 'ItemLevelMin') : n(ench, `EffectPointsMin_${+m[1]! - 1}`));
        i += m[0].length;
      } else if ((m = /^\$([/*])(-?[\d.]+);(\d*)([a-zA-Z])(\d?)/.exec(rest))) { out += put(this.#token(+(m[3] || spell), m[4]!, +(m[5] || 1), at), m[1], +m[2]!); i += m[0].length; }
      else if ((m = /^\$(\d*)([a-zA-Z])(\d?)/.exec(rest))) { const of = +(m[1] || spell), v = this.#token(of, m[2]!, +(m[3] || 1), at); out += typeof v === 'string' && raw ? String(this.#ms(of) / 1000) : put(v); i += m[0].length; }
      else { out += '$'; i++; }
    }
    return plural(out);
  }

  /** "(2 Min Cooldown)" of an item's use, or ''. */
  #cooldown(e: CsvRow): string {
    const own = this.#n.cooldown.get(n(e, 'SpellID'));
    const ms = Math.max(n(e, 'CoolDownMSec'), n(e, 'CategoryCoolDownMSec'), n(own, 'RecoveryTime'), n(own, 'CategoryRecoveryTime'));
    if (ms < 1000) return '';
    const w = this.#w, s = Math.floor(ms / 1000), parts: string[] = [];
    for (const [size, tag] of [[86400, 'DAYS_ABBR'], [3600, 'HOURS_ABBR'], [60, 'MINUTES_ABBR'], [1, 'SECONDS_ABBR']] as const) {
      const v = Math.floor((parts.length ? s % (size * (size === 1 ? 60 : size === 60 ? 60 : 24)) : s) / size);
      if (v) parts.push(w.say(tag, v));
    }
    return w.say('ITEM_COOLDOWN_TOTAL', parts.join(' '));
  }

  /** The tooltip's lines: [colour, left, right]. `it` is the item's ItemSparse row, `flavour` its text in this language. */
  lines(it: CsvRow, cls: number, sub: number, flavour: string): Line[] {
    const w = this.#w, out: Line[] = [];
    const line = (colour: Line[0], left: string, right = ''): void => { if (left || right) out.push(right ? [colour, left, right] : [colour, left]); };
    const level = n(it, 'ItemLevel'), quality = n(it, 'OverallQualityID'), slot = n(it, 'InventoryType'), id = n(it, 'ID');
    const at: At = { level, quality, slot };

    const bind = ['', 'ITEM_BIND_ON_PICKUP', 'ITEM_BIND_ON_EQUIP', 'ITEM_BIND_ON_USE', 'ITEM_BIND_QUEST', 'ITEM_BIND_TO_BNETACCOUNT', '', 'ITEM_BIND_TO_ACCOUNT', 'ITEM_BIND_TO_BNETACCOUNT', 'ITEM_BIND_TO_BNETACCOUNT'][n(it, 'Bonding')];
    if (bind) line(0, n(it, 'Flags_0') & 0x8000000 ? w.say('ITEM_BIND_TO_ACCOUNT') : w.say(bind));
    const max = n(it, 'MaxCount'), group = w.limit.get(n(it, 'LimitCategory'));
    if (group) line(0, w.say(n(group, 'Flags') & 1 ? 'ITEM_LIMIT_CATEGORY_MULTIPLE' : 'ITEM_LIMIT_CATEGORY', group.Name_lang ?? '', n(group, 'Quantity')));
    else if (max > 0) line(0, max === 1 ? w.say('ITEM_UNIQUE') : w.say('ITEM_UNIQUE_MULTIPLE', max));
    else if (n(it, 'Flags_0') & 0x80000) line(0, w.say('ITEM_UNIQUE_EQUIPPABLE'));
    if (n(it, 'StartQuestID')) line(0, w.say('ITEM_STARTS_QUEST'));

    // Slot and type; a bag says how many slots it has instead.
    const kind = w.sub.get(`${cls}:${sub}`), bag = n(it, 'ContainerSlots');
    if (bag) line(0, w.say('CONTAINER_SLOTS', bag, kind?.DisplayName_lang ?? w.say('INVTYPE_BAG')));
    else if (SLOT[slot]) line(0, w.say(`INVTYPE_${SLOT[slot]}`), slot === 16 || slot === 4 || slot === 19 || (n(kind, 'DisplayFlags') & 1) ? '' : kind?.DisplayName_lang ?? '');

    // Damage, or armor.
    const speed = n(it, 'ItemDelay') / 1000, caster = n(it, 'Flags_4') & 0x200 ? 'Caster' : '';
    if (cls === 6) { const dps = n(this.#n.damage.Ammo?.get(level), `Quality_${quality}`); if (dps) line(0, w.say('AMMO_DAMAGE_TEMPLATE', w.number(Math.floor(dps * 2) / 2, 1))); }
    if (cls === 2 && speed > 0) {
      const table = sub === 2 || sub === 3 || sub === 18 ? 'Ranged' : sub === 16 ? 'Thrown' : sub === 19 ? 'Wand' : `${slot === 17 ? 'TwoHand' : 'OneHand'}${caster}`;
      const dps = n(this.#n.damage[table]?.get(level), `Quality_${quality}`), avg = dps * speed, spread = n(it, 'DmgVariance') / 2;
      if (dps) {
        const lo = Math.floor(avg * (1 - spread)), hi = Math.floor(avg * (1 + spread) + 0.5);
        line(0, w.say('DAMAGE_TEMPLATE', w.number(lo), w.number(hi)), `${w.say('SPEED')} ${speed.toFixed(2).replace('.', w.strings.get('DECIMAL_SEPERATOR') ?? '.')}`);
        line(0, w.say('DPS_TEMPLATE', w.number((lo + hi) / 2 / speed, 1)));
      }
    }
    if (cls === 4) {
      const mat = (['', 'Cloth', 'Leather', 'Mail', 'Plate'] as const)[sub] ?? '';
      const armor = slot === 14 ? n(this.#n.shield.get(level), `Quality_${quality}`)
        : mat ? n(this.#n.armorTotal.get(level), mat) * n(this.#n.armorQuality.get(level), `Qualitymod_${quality}`) * n(this.#n.armorSlot.get(slot === 20 ? 5 : slot), `${mat === 'Mail' ? 'Chain' : mat}modifier`) : 0;
      if (armor > 0) line(0, w.say('ARMOR_TEMPLATE', w.number(Math.floor(armor + 0.5))));
      if (slot === 14 && armor > 0) line(0, w.say('SHIELD_BLOCK_TEMPLATE', w.number(Math.floor(armor * 2.5))));
    }

    // Stats: the primary ones first, resistances after them, then the green ones.
    const stats: [number, number][] = [];
    for (let k = 0; k < 10; k++) {
      const s = n(it, `StatModifier_bonusStat_${k}`), g = BUDGET[slot] ?? -1;
      const v = s >= 0 && it[`StatModifier_bonusStat_${k}`] !== '-1' && g >= 0 ? Math.round((n(it, `StatPercentEditor_${k}`) * this.budgetOf(level, quality, g)) / 10000) : 0;
      if (v) stats.push([s, v]);
    }
    const order = (s: number): number => (PRIMARY.includes(s) ? PRIMARY.indexOf(s) : s in RESIST ? 10 : 20);
    for (const [s, v] of stats.sort((a, b) => order(a[0]) - order(b[0]))) {
      if (s in RESIST) { line(0, w.say('ITEM_RESIST_SINGLE', v > 0 ? '+' : '-', Math.abs(v), w.say(`SPELL_SCHOOL${RESIST[s]}_CAP`))); continue; }
      const name = w.say(`ITEM_MOD_${STAT[s] ?? ''}_SHORT`);
      const plus = `${v > 0 ? '+' : '-'}${w.number(Math.abs(v))}`;
      if (name) line(order(s) < 20 ? 0 : 1, w.lang === 'ko' ? `${name} ${plus}` : w.lang === 'tw' ? plus + name : `${plus} ${name}`);
    }

    // Who can use it.
    const named = (mask: number, rows: CsvRow[], bit: (r: CsvRow) => number): string => rows.filter((r) => bit(r) >= 0 && bit(r) < 31 && mask & (1 << bit(r))).map((r) => r.Name_lang ?? '').join(', ');
    const classes = n(it, 'AllowableClass');
    if (classes > 0 && (classes & 1535) !== 1535) line(0, w.say('ITEM_CLASSES_ALLOWED', named(classes, w.classes, (r) => n(r, 'ID') - 1)));
    const need = n(it, 'RequiredLevel'), skill = w.skill.get(n(it, 'RequiredSkill')), rank = n(it, 'RequiredSkillRank'), ability = w.spellName.get(n(it, 'RequiredAbility'));
    if (need > 1) line(0, w.say('ITEM_MIN_LEVEL', need));
    if (skill) line(0, rank > 0 ? w.say('ITEM_MIN_SKILL', skill.DisplayName_lang ?? '', rank) : w.say('ITEM_REQ_SKILL', skill.DisplayName_lang ?? ''));
    if (ability) line(0, w.say('ITEM_REQ_SKILL', ability.Name_lang ?? ''));
    const faction = w.faction.get(n(it, 'MinFactionID'));
    if (faction) line(0, w.say('ITEM_REQ_REPUTATION', faction.Name_lang ?? '', w.say(`FACTION_STANDING_LABEL${n(it, 'MinReputation') + 1}`)));

    // What it does.
    const effects = this.#n.effectsOf.get(id) ?? [], teaches = effects.some((e) => n(e, 'TriggerType') === 6); // a recipe or a spell's book: its text says what
    if (teaches && flavour) line(1, `${w.say('ITEM_SPELL_TRIGGER_ONUSE')} ${clean(flavour)}`);
    for (const e of teaches ? [] : effects) {
      const type = n(e, 'TriggerType'), text = this.spellText(n(e, 'SpellID'), at);
      if (!text) continue;
      const when = type === 1 ? 'ITEM_SPELL_TRIGGER_ONEQUIP' : type === 2 ? 'ITEM_SPELL_TRIGGER_ONPROC' : 'ITEM_SPELL_TRIGGER_ONUSE', cd = type === 0 || type === 5 ? this.#cooldown(e) : '';
      line(1, `${w.say(when)} ${text}${cd ? ' ' + cd : ''}`);
    }
    const set = w.set.get(n(it, 'ItemSet'));
    if (set) {
      line(2, w.say('ITEM_SET_NAME', set.Name_lang ?? '', 0, Array.from({ length: 17 }, (_, k) => n(set, `ItemID_${k}`)).filter(Boolean).length));
      for (const s of (this.#n.setSpells.get(n(set, 'ID')) ?? []).sort((a, b) => n(a, 'Threshold') - n(b, 'Threshold'))) {
        const text = this.spellText(n(s, 'SpellID'), at);
        if (text) line(3, w.say('ITEM_SET_BONUS_GRAY', n(s, 'Threshold'), text));
      }
    }
    if (flavour && !teaches) line(2, `"${clean(flavour)}"`);
    return out;
  }
}
interface At { level: number; quality: number; slot: number }
const TO: Record<string, string> = { en: ' to ', de: ' bis ', es: ' a ', fr: ' à ', pt: ' a ', ru: ' - ', ko: '~', zh: '到', tw: '到' };
