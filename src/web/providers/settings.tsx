import { type ReactNode, createContext, useCallback, useMemo, useState } from 'react';
import { useFilledContext } from './context.ts';
import { SETTINGS_KEY, type Settings, readSettings, writeSettings } from './saved-settings.ts';
import type { PageStorage } from './storage.ts';

/** The settings and how to change them. */
interface SettingsControl {
  readonly settings: Settings;
  /** Changes some of the settings, and remembers all of them for the next visit. */
  readonly changeSettings: (change: Partial<Settings>) => void;
}

/** Props of {@link SettingsProvider}. */
interface SettingsProviderProps {
  readonly storage: PageStorage;
  /** The language of the browser, such as `de-DE`. */
  readonly browserLanguage: string;
  readonly children: ReactNode;
}

const SettingsContext = createContext<SettingsControl | null>(null);

/** Shares what the player has set. */
const SettingsProvider = ({ storage, browserLanguage, children }: SettingsProviderProps) => {
  const [settings, setSettings] = useState(() => readSettings(storage.getItem(SETTINGS_KEY), browserLanguage));
  const changeSettings = useCallback((change: Partial<Settings>) => {
    const changed = { ...settings, ...change };
    storage.setItem(SETTINGS_KEY, writeSettings(changed));
    setSettings(changed);
  }, [settings, storage]);
  const control = useMemo(() => ({ settings, changeSettings }), [settings, changeSettings]);
  return <SettingsContext value={control}>{children}</SettingsContext>;
};

const useSettings = (): SettingsControl => useFilledContext(SettingsContext, 'SettingsProvider');

export { SettingsProvider, useSettings };
