import { type Choice, Dropdown } from '../../components/dropdown/dropdown.tsx';
import { useSettings } from '../../providers/settings.tsx';
import { LANGUAGES, LANGUAGE_NAMES, type Language } from '../../text/languages.ts';

const CHOICES: readonly Choice<Language>[] = LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] }));

/** Chooses the language of the game's names. */
const LanguageControl = () => {
  const { settings, changeSettings } = useSettings();
  return <Dropdown name="Language" choices={CHOICES} value={settings.language} onChange={(language) => changeSettings({ language })} />;
};

export { LanguageControl };
