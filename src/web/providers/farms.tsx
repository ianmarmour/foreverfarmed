import { type ReactNode, createContext, use, useDeferredValue, useMemo } from 'react';
import { type FarmChoice, type MobFarm, calculateFarms } from '../mobs/farms.ts';
import { useFilledContext } from './context.ts';
import { useMarketLoad } from './market.tsx';
import type { Settings } from './saved-settings.ts';
import { useSettings } from './settings.tsx';

/** Every mob's farm, and whether better ones are on their way. */
interface FarmLoad {
  readonly farms: Promise<readonly MobFarm[]>;
  /** The settings behind `farms`. */
  readonly choice: FarmChoice;
  /** Whether the loot tables that a minimum chance needs are still loading. */
  readonly isLoadingPools: boolean;
}

/** Props of {@link FarmsProvider}. */
interface FarmsProviderProps {
  readonly children: ReactNode;
}

const FarmsContext = createContext<FarmLoad | null>(null);

const useFarmChoice = ({ damagePerSecond, health, travelSpeed, layerSwaps, mobFilters }: Settings, minimumChance: number): FarmChoice => {
  const includesSkinning = mobFilters.has('skin');
  return useMemo(
    () => ({ damagePerSecond, health, travelSpeed, layerSwaps, includesSkinning, minimumChance }),
    [damagePerSecond, health, travelSpeed, layerSwaps, includesSkinning, minimumChance],
  );
};

/**
 * Shares what an hour of farming each mob earns with the player's settings. A minimum chance needs every loot table, so the
 * farms without one are shown until those have loaded.
 */
const FarmsProvider = ({ children }: FarmsProviderProps) => {
  const { settings } = useSettings();
  const market = useMarketLoad();
  const minimumChance = useDeferredValue(settings.minimumChance, 0);
  const choice = useDeferredValue(useFarmChoice(settings, minimumChance));
  const farms = useMemo(() => calculateFarms(market, choice), [market, choice]);
  const isLoadingPools = settings.minimumChance > 0 && settings.minimumChance !== choice.minimumChance;
  const load = useMemo(() => ({ farms, choice, isLoadingPools }), [farms, choice, isLoadingPools]);
  return <FarmsContext value={load}>{children}</FarmsContext>;
};

const useFarmLoad = (): FarmLoad => useFilledContext(FarmsContext, 'FarmsProvider');
/** Every mob's farm, the best first. */
const useFarms = (): readonly MobFarm[] => use(useFarmLoad().farms);
const useIsLoadingPools = (): boolean => useFarmLoad().isLoadingPools;

export { FarmsProvider, useFarmLoad, useFarms, useIsLoadingPools };
