/** The languages that the game's names are shown in, with their own names. */
const LANGUAGE_NAMES = {
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  pt: 'Português',
  ru: 'Русский',
  ko: '한국어',
  zh: '简体中文',
  tw: '繁體中文',
} as const;

/** A language that the game's names are shown in. */
type Language = keyof typeof LANGUAGE_NAMES;

/** A language whose names are in a file of their own. */
type ForeignLanguage = Exclude<Language, 'en'>;

const isLanguage = (code: string): code is Language => Object.hasOwn(LANGUAGE_NAMES, code);

const LANGUAGES: readonly Language[] = Object.keys(LANGUAGE_NAMES).filter(isLanguage);

/** The language of a browser, or English when the game has no names in it. */
const guessLanguage = (browserLanguage: string): Language => {
  const code = browserLanguage.toLowerCase();
  if (code.startsWith('zh-tw') || code.startsWith('zh-hk')) return 'tw';
  const family = code.slice(0, 2);
  return isLanguage(family) ? family : 'en';
};

export { LANGUAGES, LANGUAGE_NAMES, guessLanguage, isLanguage };
export type { ForeignLanguage, Language };
