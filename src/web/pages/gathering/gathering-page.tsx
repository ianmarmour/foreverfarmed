import { Suspense, useState } from 'react';
import type { Profession } from '../../../schema/gathering.ts';
import { BoardSkeleton } from '../../components/board/board-skeleton.tsx';
import { BoardTools } from '../../components/board/board-tools.tsx';
import { SearchBox } from '../../components/search-box/search-box.tsx';
import { WORDS } from '../../gathering/words.ts';
import { SharedDataProvider } from '../../providers/shared-data.tsx';
import { LOOP_COLUMNS, LOOP_SORTING } from './columns.tsx';
import { GatherSettings } from './gather-settings.tsx';
import { LoopBoard } from './loop-board.tsx';

/** Props of {@link GatheringPage}. */
interface GatheringPageProps {
  readonly profession: Profession;
}

/** The Herbing or Mining tab: which zones are worth riding around in. */
const GatheringPage = ({ profession }: GatheringPageProps) => {
  const [search, setSearch] = useState('');
  return (
    <section>
      <BoardTools isWithoutFilters>
        <GatherSettings profession={profession} />
        <SearchBox placeholder={WORDS[profession].search} onSearch={setSearch} />
      </BoardTools>
      <Suspense fallback={<BoardSkeleton columns={LOOP_COLUMNS[profession]} defaultSorting={LOOP_SORTING} />}>
        <SharedDataProvider><LoopBoard profession={profession} search={search} /></SharedDataProvider>
      </Suspense>
    </section>
  );
};

export { GatheringPage };
