import { type ReactNode, createContext, use, useDeferredValue } from 'react';
import { type Market, loadMarket } from '../mobs/farms.ts';
import { useFilledContext } from './context.ts';
import { useSettings } from './settings.tsx';

/** Props of {@link MarketProvider}. */
interface MarketProviderProps {
  readonly children: ReactNode;
}

const MarketContext = createContext<Promise<Market> | null>(null);

/** Shares the prices of the player's auction house. After a change, the old prices stay until the new ones are here. */
const MarketProvider = ({ children }: MarketProviderProps) => {
  const houseKey = useDeferredValue(useSettings().settings.houseKey);
  return <MarketContext value={loadMarket(houseKey)}>{children}</MarketContext>;
};

const useMarketLoad = (): Promise<Market> => useFilledContext(MarketContext, 'MarketProvider');
const useMarket = (): Market => use(useMarketLoad());

export { MarketProvider, useMarket, useMarketLoad };
