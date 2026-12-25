// The player's settings as the browser remembers them. The short keys are those that the site has always saved, so that nobody
// loses their settings.
import { z } from 'zod';
import { DEFAULT_LAYER_SWAPS, LAYER_SWAP_CHOICES } from '../../domain/farm.ts';
import { DEFAULT_MOB_FILTERS, type MobFilterId, isMobFilter } from '../mobs/filters.ts';
import { type Language, guessLanguage, isLanguage } from '../text/languages.ts';

/** What to gather in a dungeon: nothing, herbs, ore, or both. */
type DungeonGathering = '' | 'h' | 'o' | 'ho';

/** Everything a player can set, apart from the gathering tabs. */
interface Settings {
  /** The key of the auction house, or null until the player has chosen one. */
  readonly houseKey: string | null;
  readonly language: Language;
  readonly mobFilters: ReadonlySet<MobFilterId>;
  readonly damagePerSecond: number;
  /** How much damage the character can take in one pull. */
  readonly health: number;
  /** Yards a second between spawn points. */
  readonly travelSpeed: number;
  /** Layer swaps an hour. */
  readonly layerSwaps: number;
  /** Drops with a lower chance than this percentage don't count. */
  readonly minimumChance: number;
  /** The damage a second of a dungeon group together. */
  readonly groupDamage: number;
  readonly dungeonRun: 'boss' | 'full';
  readonly opensChests: boolean;
  readonly dungeonGathering: DungeonGathering;
  readonly countsReals: boolean;
}

/** The name that the settings are saved under. */
const SETTINGS_KEY = 'loot-ledger';

/** The travel speeds to choose from, in yards a second. */
const TRAVEL_SPEEDS: readonly number[] = [7, 9.8, 11.2, 14];

/** Reads a value that is missing or makes no sense as undefined, so that the default takes its place. */
const allowMissing = <Schema extends z.ZodType>(schema: Schema) => schema.optional().catch(undefined);
const allowOneOf = (choices: readonly number[]) => allowMissing(z.number().refine((value) => choices.includes(value)));

const storedText = z.codec(z.string(), z.unknown(), {
  decode: (text, context): unknown => {
    try {
      return JSON.parse(text);
    } catch (error) {
      context.issues.push({ code: 'invalid_format', format: 'json', input: text, message: String(error) });
      return z.NEVER;
    }
  },
  encode: (value) => JSON.stringify(value),
});

const savedSchema = z.object({
  h: allowMissing(z.string()),
  lang: allowMissing(z.string().refine(isLanguage)),
  mf: allowMissing(z.array(z.string())),
  d: allowMissing(z.number().min(1)),
  hl: allowMissing(z.number().min(1)),
  tr: allowOneOf(TRAVEL_SPEEDS),
  ly: allowOneOf(LAYER_SWAP_CHOICES),
  c: allowMissing(z.number().min(0).max(100)),
  gd: allowMissing(z.number().min(1)),
  du: allowMissing(z.enum(['boss', 'full'])),
  db: allowMissing(z.enum(['0', '1'])),
  dg: allowMissing(z.enum(['', 'h', 'o', 'ho'])),
  dr: allowMissing(z.enum(['0', '1'])),
});

/** Filters saved before the Confidence group existed get its defaults. */
const readFilters = (saved: readonly string[] | undefined): ReadonlySet<MobFilterId> => {
  if (!saved) return DEFAULT_MOB_FILTERS;
  const known = saved.filter(isMobFilter);
  return new Set(saved.some((id) => id.startsWith('conf')) ? known : [...known, 'confHigh', 'confMed']);
};

/** The settings in a saved text, with a default for everything that is missing or makes no sense. */
const readSettings = (saved: string | null, browserLanguage: string): Settings => {
  const { data = {} } = storedText.pipe(savedSchema).safeParse(saved ?? '{}');
  return {
    houseKey: data.h ?? null,
    language: data.lang ?? guessLanguage(browserLanguage),
    mobFilters: readFilters(data.mf),
    damagePerSecond: data.d ?? 350,
    health: data.hl ?? 5000,
    travelSpeed: data.tr ?? 11.2,
    layerSwaps: data.ly ?? DEFAULT_LAYER_SWAPS,
    minimumChance: data.c ?? 0,
    groupDamage: data.gd ?? 1200,
    dungeonRun: data.du ?? 'boss',
    opensChests: data.db !== '0',
    dungeonGathering: data.dg ?? '',
    countsReals: data.dr === '1',
  };
};

const writeSettings = (settings: Settings): string => {
  const saved: z.input<typeof savedSchema> = {
    h: settings.houseKey ?? undefined,
    lang: settings.language,
    mf: [...settings.mobFilters],
    d: settings.damagePerSecond,
    c: settings.minimumChance,
    ly: settings.layerSwaps,
    tr: settings.travelSpeed,
    hl: settings.health,
    gd: settings.groupDamage,
    db: settings.opensChests ? '1' : '0',
    dg: settings.dungeonGathering,
    dr: settings.countsReals ? '1' : '0',
    du: settings.dungeonRun,
  };
  return JSON.stringify(saved);
};

export { SETTINGS_KEY, TRAVEL_SPEEDS, readSettings, writeSettings };
export type { DungeonGathering, Settings };
