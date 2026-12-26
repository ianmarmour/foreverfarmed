import { useSuspenseQuery } from '@tanstack/react-query';
import { type ReactNode, createContext, useDeferredValue, useMemo } from 'react';
import type { DungeonSettings } from '../../domain/dungeon.ts';
import { type DungeonRuns, createRunsQuery } from '../dungeons/runs.ts';
import { useFilledContext } from './context.ts';
import { useShownFarms } from './farms.tsx';
import { useShownHouse } from './market.tsx';
import { useSettings } from './settings.tsx';

/** Props of {@link DungeonsProvider}. */
interface DungeonsProviderProps {
  readonly children: ReactNode;
}

const DungeonsContext = createContext<DungeonSettings | null>(null);

const useDungeonChoice = (): DungeonSettings => {
  const { groupDamage, dungeonRun, opensChests, dungeonGathering, countsReals } = useSettings().settings;
  const { includesSkinning, minimumChance } = useShownFarms().choice;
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

/** Shares the settings that the runs depend on. After a change, the old ones stay until the new runs are here. */
const DungeonsProvider = ({ children }: DungeonsProviderProps) => (
  <DungeonsContext value={useDeferredValue(useDungeonChoice())}>{children}</DungeonsContext>
);

/** What a run of each dungeon earns. Its files load once something asks for it. */
const useDungeons = (): DungeonRuns => {
  const { houseKey } = useShownHouse();
  const { choice: farmChoice } = useShownFarms();
  const settings = useFilledContext(DungeonsContext, 'DungeonsProvider');
  return useSuspenseQuery(createRunsQuery({ houseKey, farmChoice, settings })).data;
};

export { DungeonsProvider, useDungeons };
