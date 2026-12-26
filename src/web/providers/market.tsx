import { usePrefetchQuery } from '@tanstack/react-query';
import { type ReactNode, createContext, useDeferredValue, useMemo } from 'react';
import { createMarketQuery } from '../mobs/farms.ts';
import { useFilledContext } from './context.ts';
import { useSettings } from './settings.tsx';

/** The auction house whose prices the page shows. */
interface ShownHouse {
  /** Its key, or `null` for the first one. */
  readonly houseKey: string | null;
}

/** Props of {@link MarketProvider}. */
interface MarketProviderProps {
  readonly children: ReactNode;
}

const MarketContext = createContext<ShownHouse | null>(null);

/** Shares which auction house the page shows. After a change, the old one stays until the new prices are here. */
const MarketProvider = ({ children }: MarketProviderProps) => {
  const houseKey = useDeferredValue(useSettings().settings.houseKey);
  usePrefetchQuery(createMarketQuery(houseKey));
  return <MarketContext value={useMemo(() => ({ houseKey }), [houseKey])}>{children}</MarketContext>;
};

const useShownHouse = (): ShownHouse => useFilledContext(MarketContext, 'MarketProvider');

export { MarketProvider, useShownHouse };
