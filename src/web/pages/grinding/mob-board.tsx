import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';
import { Board } from '../../components/board/board.tsx';
import { filterMobs } from '../../mobs/filters.ts';
import { searchMobs } from '../../mobs/search.ts';
import { useItems } from '../../providers/catalog.ts';
import { useFarms } from '../../providers/farms.tsx';
import { useNames } from '../../providers/language.tsx';
import { useMarket } from '../../providers/market.tsx';
import { useSettings } from '../../providers/settings.tsx';
import { MOB_COLUMNS, MOB_SORTING, type MobEntry } from './columns.tsx';

/** Props of {@link MobBoard}. */
interface MobBoardProps {
  /** What the player searches for, or an empty text. */
  readonly search: string;
}

const getMobId = ({ farm }: MobEntry): string => String(farm.mob.id);

/** The mobs that the filters and the search leave, with their names. */
const useMobEntries = (search: string): readonly MobEntry[] => {
  const { mobFilters } = useSettings().settings;
  const farms = useFarms();
  const items = useItems();
  const names = useNames();
  const filtered = useMemo(() => filterMobs(farms, mobFilters), [farms, mobFilters]);
  return useMemo(
    () => searchMobs(filtered, search, items, names).map((farm) => ({ farm, name: names.findMobName(farm.mob) })),
    [filtered, search, items, names],
  );
};

/** Every mob by the gold an hour of farming it earns. Other filters sort it by gold again. */
const MobBoard = ({ search }: MobBoardProps) => {
  const { mobFilters } = useSettings().settings;
  const { house } = useMarket();
  const entries = useMobEntries(search);
  const navigate = useNavigate();
  return (
    <Board
      key={[...mobFilters].join()}
      columns={MOB_COLUMNS}
      entries={entries}
      defaultSorting={MOB_SORTING}
      pageKey={`${house.key} ${search}`}
      emptyText="No mob matches. Try another search or remove a filter."
      getId={getMobId}
      onOpen={(entry) => void navigate({ to: '/$tab/mob/$mobId', params: { tab: 'grinding', mobId: getMobId(entry) } })}
    />
  );
};

export { MobBoard };
