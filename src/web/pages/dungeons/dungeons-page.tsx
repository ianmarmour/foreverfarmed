import { Suspense, useState } from 'react';
import { BoardSkeleton } from '../../components/board/board-skeleton.tsx';
import { BoardTools } from '../../components/board/board-tools.tsx';
import { SearchBox } from '../../components/search-box/search-box.tsx';
import { SharedDataProvider } from '../../providers/shared-data.tsx';
import { DUNGEON_COLUMNS, DUNGEON_SORTING } from './columns.tsx';
import { DungeonBoard } from './dungeon-board.tsx';
import classes from './dungeons.module.css';
import { RunSettings } from './run-settings.tsx';

/** The Dungeons tab: what a run of each dungeon earns. */
const DungeonsPage = () => {
  const [search, setSearch] = useState('');
  return (
    <section>
      <BoardTools isWithoutFilters>
        <RunSettings />
        <SearchBox placeholder="Search dungeons or items…" onSearch={setSearch} />
      </BoardTools>
      <Suspense fallback={<BoardSkeleton columns={DUNGEON_COLUMNS} defaultSorting={DUNGEON_SORTING} className={classes.board} />}>
        <SharedDataProvider><DungeonBoard search={search} /></SharedDataProvider>
      </Suspense>
    </section>
  );
};

export { DungeonsPage };
