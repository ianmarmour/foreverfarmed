import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';
import type { GatherLoop } from '../../../domain/loop.ts';
import type { Profession } from '../../../schema/gathering.ts';
import { Board } from '../../components/board/board.tsx';
import { searchLoops } from '../../gathering/loops.ts';
import { WORDS } from '../../gathering/words.ts';
import { useLoops } from '../../providers/gathering.tsx';
import { useNames } from '../../providers/shared-data.tsx';
import { createSlug } from '../../text/search.ts';
import { LOOP_COLUMNS, LOOP_SORTING } from './columns.tsx';

/** Props of {@link LoopBoard}. */
interface LoopBoardProps {
  readonly profession: Profession;
  /** What the player searches for, or an empty text. */
  readonly search: string;
}

const getId = ({ zoneId }: GatherLoop): string => String(zoneId);

/** The best loop of every zone, by the gold that an hour on it earns. */
const LoopBoard = ({ profession, search }: LoopBoardProps) => {
  const { index, loops } = useLoops(profession);
  const names = useNames();
  const navigate = useNavigate();
  const entries = useMemo(() => searchLoops(loops, search, names), [loops, search, names]);
  const { skill, emptySearch, tab } = WORDS[profession];
  return (
    <Board
      columns={LOOP_COLUMNS[profession]}
      entries={entries}
      defaultSorting={LOOP_SORTING}
      pageKey={search}
      emptyText={loops.length === 0 ? `Loops start at ${skill.toLowerCase()} ${index.skills[0]}.` : emptySearch}
      getId={getId}
      onOpen={({ name }) => void navigate({ to: '/$tab/$name', params: { tab, name: createSlug(name) } })}
    />
  );
};

export { LoopBoard };
