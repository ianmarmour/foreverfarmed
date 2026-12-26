import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';
import type { DungeonFarm } from '../../../domain/dungeon.ts';
import { Board } from '../../components/board/board.tsx';
import { searchDungeons } from '../../dungeons/search.ts';
import { useDungeons } from '../../providers/dungeons.tsx';
import { useNames } from '../../providers/shared-data.tsx';
import { createSlug } from '../../text/search.ts';
import { DUNGEON_COLUMNS, DUNGEON_SORTING } from './columns.tsx';
import classes from './dungeons.module.css';

/** Props of {@link DungeonBoard}. */
interface DungeonBoardProps {
  /** What the player searches for, or an empty text. */
  readonly search: string;
}

const getName = ({ name }: DungeonFarm): string => name;

/** Every dungeon by the gold that an hour of runs earns each player. */
const DungeonBoard = ({ search }: DungeonBoardProps) => {
  const { farms } = useDungeons();
  const names = useNames();
  const navigate = useNavigate();
  const entries = useMemo(
    () => searchDungeons(farms, search, names).toSorted((first, second) => second.copperPerHour - first.copperPerHour),
    [farms, search, names],
  );
  return (
    <Board
      columns={DUNGEON_COLUMNS}
      entries={entries}
      defaultSorting={DUNGEON_SORTING}
      pageKey={search}
      emptyText="No dungeon matches. Try another search."
      className={classes.board}
      getId={getName}
      onOpen={({ name }) => void navigate({ to: '/$tab/$name', params: { tab: 'dungeons', name: createSlug(name) } })}
    />
  );
};

export { DungeonBoard };
