import { type ReactNode, createContext, use, useDeferredValue, useMemo } from 'react';
import type { DungeonSettings } from '../../domain/dungeon.ts';
import { type DungeonRuns, calculateRuns } from '../dungeons/runs.ts';
import { loadOnce } from '../files/load.ts';
import { useFilledContext } from './context.ts';
import { useFarmLoad } from './farms.tsx';
import { useMarketLoad } from './market.tsx';
import { useSettings } from './settings.tsx';

/** Props of {@link DungeonsProvider}. */
interface DungeonsProviderProps {
  readonly children: ReactNode;
}

const DungeonsContext = createContext<(() => Promise<DungeonRuns>) | null>(null);

const useDungeonChoice = (): DungeonSettings => {
  const { groupDamage, dungeonRun, opensChests, dungeonGathering, countsReals } = useSettings().settings;
  const { includesSkinning, minimumChance } = useFarmLoad().choice;
  return useMemo(() => ({
    groupDamagePerSecond: groupDamage,
    isBossRun: dungeonRun === 'boss',
    opensChests,
    gathersHerbs: dungeonGathering.includes('h'),
    gathersOre: dungeonGathering.includes('o'),
    countsReals,
    includesSkinning,
    minimumChance,
  }), [groupDamage, dungeonRun, opensChests, dungeonGathering, countsReals, includesSkinning, minimumChance]);
};

/** Shares what a run of each dungeon earns with the player's settings. Its files load once something asks for them. */
const DungeonsProvider = ({ children }: DungeonsProviderProps) => {
  const { farms } = useFarmLoad();
  const market = useMarketLoad();
  const choice = useDeferredValue(useDungeonChoice());
  const load = useMemo(() => loadOnce(() => calculateRuns(market, farms, choice)), [market, farms, choice]);
  return <DungeonsContext value={load}>{children}</DungeonsContext>;
};

const useDungeons = (): DungeonRuns => use(useFilledContext(DungeonsContext, 'DungeonsProvider')());

export { DungeonsProvider, useDungeons };
