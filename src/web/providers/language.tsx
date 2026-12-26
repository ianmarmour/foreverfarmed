import { usePrefetchQuery } from '@tanstack/react-query';
import { type ReactNode, createContext, useDeferredValue } from 'react';
import type { Language } from '../text/languages.ts';
import { createNamesQuery } from '../text/names.ts';
import { useFilledContext } from './context.ts';
import { useSettings } from './settings.tsx';

/** Props of {@link LanguageProvider}. */
interface LanguageProviderProps {
  readonly children: ReactNode;
}

const LanguageContext = createContext<Language | null>(null);

/** Shares the language of the game's names. After a change, the old one stays until the new names are here. */
const LanguageProvider = ({ children }: LanguageProviderProps) => {
  const language = useDeferredValue(useSettings().settings.language);
  usePrefetchQuery(createNamesQuery(language));
  return <LanguageContext value={language}>{children}</LanguageContext>;
};

const useShownLanguage = (): Language => useFilledContext(LanguageContext, 'LanguageProvider');

export { LanguageProvider, useShownLanguage };
