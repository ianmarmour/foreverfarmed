import { type ReactNode, createContext, use, useDeferredValue } from 'react';
import { type Names, loadNames } from '../text/names.ts';
import { useFilledContext } from './context.ts';
import { useSettings } from './settings.tsx';

/** Props of {@link LanguageProvider}. */
interface LanguageProviderProps {
  readonly children: ReactNode;
}

const NamesContext = createContext<Promise<Names> | null>(null);

/** Shares the game's names in the player's language. After a change, the old names stay until the new ones are here. */
const LanguageProvider = ({ children }: LanguageProviderProps) => {
  const language = useDeferredValue(useSettings().settings.language);
  return <NamesContext value={loadNames(language)}>{children}</NamesContext>;
};

const useNames = (): Names => use(useFilledContext(NamesContext, 'LanguageProvider'));

export { LanguageProvider, useNames };
