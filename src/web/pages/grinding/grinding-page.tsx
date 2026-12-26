import { Suspense, useState } from 'react';
import { BoardSkeleton } from '../../components/board/board-skeleton.tsx';
import { BoardTools } from '../../components/board/board-tools.tsx';
import { SearchBox } from '../../components/search-box/search-box.tsx';
import { useIsLoadingPools } from '../../providers/farms.tsx';
import { SharedDataProvider } from '../../providers/shared-data.tsx';
import { MOB_COLUMNS, MOB_SORTING } from './columns.tsx';
import { FarmSettings } from './farm-settings.tsx';
import { Filters } from './filters/filters.tsx';
import { MobBoard } from './mob-board.tsx';

/** The Grinding tab: which mobs are worth farming. */
const GrindingPage = () => {
  const [search, setSearch] = useState('');
  return (
    <section>
      <BoardTools note={useIsLoadingPools() ? 'Loading every loot table…' : undefined}>
        <Filters />
        <FarmSettings />
        <SearchBox placeholder="Search mobs, zones or items…" onSearch={setSearch} />
      </BoardTools>
      <Suspense fallback={<BoardSkeleton columns={MOB_COLUMNS} defaultSorting={MOB_SORTING} />}>
        <SharedDataProvider><MobBoard search={search} /></SharedDataProvider>
      </Suspense>
    </section>
  );
};

export { GrindingPage };
