/** A language of the site besides English. */
type Language = 'de' | 'es' | 'fr' | 'pt' | 'ru' | 'ko' | 'zh' | 'tw';

/** The game client's name for each language. */
const LOCALES: ReadonlyMap<Language, string> = new Map([
  ['de', 'deDE'],
  ['es', 'esES'],
  ['fr', 'frFR'],
  ['pt', 'ptBR'],
  ['ru', 'ruRU'],
  ['ko', 'koKR'],
  ['zh', 'zhCN'],
  ['tw', 'zhTW'],
]);

export { LOCALES };
export type { Language };
