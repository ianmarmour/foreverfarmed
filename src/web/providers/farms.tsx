import { usePrefetchQuery, useSuspenseQuery } from '@tanstack/react-query';
import { type ReactNode, createContext, useDeferredValue, useMemo } from 'react';
import { type FarmChoice, type MobFarm, createFarmsQuery } from '../mobs/farms.ts';
import { useFilledContext } from './context.ts';
import { useShownHouse } from './market.tsx';
import type { Settings } from './saved-settings.ts';
import { useSettings } from './settings.tsx';

/** The settings behind the farms that the page shows, and whether better farms are on their way. */
interface ShownFarms {
  readonly choice: FarmChoice;
  /** Whether the loot tables that a minimum chance needs are still loading. */
  readonly isLoadingPools: boolean;
}

/** Props of {@link FarmsProvider}. */
interface FarmsProviderProps {
  readonly children: ReactNode;
}

const FarmsContext = createContext<ShownFarms | null>(null);

const useFarmChoice = ({ damagePerSecond, health, travelSpeed, layerSwaps, mobFilters }: Settings, minimumChance: number): FarmChoice => {
  const includesSkinning = mobFilters.has('skin');
  return useMemo(
    () => ({ damagePerSecond, health, travelSpeed, layerSwaps, includesSkinning, minimumChance }),
    [damagePerSecond, health, travelSpeed, layerSwaps, includesSkinning, minimumChance],
  );
};

/**
 * Shares the settings that the farms depend on. After a change, the old ones stay until the new farms are here. A minimum chance
 * needs every loot table, so the page starts with the farms without one.
 */
const FarmsProvider = ({ children }: FarmsProviderProps) => {
  const { settings } = useSettings();
  const minimumChance = useDeferredValue(settings.minimumChance, 0);
  const choice = useDeferredValue(useFarmChoice(settings, minimumChance));
  usePrefetchQuery(createFarmsQuery(useShownHouse().houseKey, choice));
  const isLoadingPools = settings.minimumChance > 0 && settings.minimumChance !== choice.minimumChance;
  const shown = useMemo(() => ({ choice, isLoadingPools }), [choice, isLoadingPools]);
  return <FarmsContext value={shown}>{children}</FarmsContext>;
};

const useShownFarms = (): ShownFarms => useFilledContext(FarmsContext, 'FarmsProvider');
/** Every mob's farm, the best first. */
const useFarms = (): readonly MobFarm[] => useSuspenseQuery(createFarmsQuery(useShownHouse().houseKey, useShownFarms().choice)).data;
const useIsLoadingPools = (): boolean => useShownFarms().isLoadingPools;

export { FarmsProvider, useFarms, useIsLoadingPools, useShownFarms };
