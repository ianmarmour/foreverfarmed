import { useSettings } from '../../providers/settings.tsx';
import { LANGUAGES, LANGUAGE_NAMES, isLanguage } from '../../text/languages.ts';

/** Chooses the language of the game's names. */
const LanguageControl = () => {
  const { settings: { language }, changeSettings } = useSettings();
  const choose = (code: string): void => {
    if (isLanguage(code)) changeSettings({ language: code });
  };
  return (
    <select aria-label="Language" value={language} onChange={(event) => choose(event.currentTarget.value)}>
      {LANGUAGES.map((code) => <option key={code} value={code}>{LANGUAGE_NAMES[code]}</option>)}
    </select>
  );
};

export { LanguageControl };
