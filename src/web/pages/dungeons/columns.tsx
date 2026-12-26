// The columns of the Dungeons board.
import { createColumnHelper } from '@tanstack/react-table';
import type { DungeonFarm } from '../../../domain/dungeon.ts';
import cells from '../../components/board/cells.module.css';
import { ALPHABETICAL, type BoardFeatures, LARGEST_FIRST, RANK_COLUMN, SMALLEST_FIRST } from '../../components/board/columns.ts';
import { TopItems } from '../../components/board/top-items.tsx';
import { Dash } from '../../components/dash/dash.tsx';
import { Money } from '../../components/money/money.tsx';
import { formatDungeonLevels } from '../../dungeons/texts.ts';
import { useNames } from '../../providers/shared-data.tsx';
import { formatDuration } from '../../text/time.ts';
import classes from './dungeons.module.css';

/** Props of {@link TopDropsCell}. */
interface TopDropsCellProps {
  readonly farm: DungeonFarm;
}

/** Props of {@link ShareCell}. */
interface ShareCellProps extends TopDropsCellProps {
  /** Copper that a run earns the whole group. */
  readonly copper: number;
}

/** What one player gets of a part of a run's gold. */
const ShareCell = ({ farm, copper }: ShareCellProps) => (copper > 0 ? <Money amount={copper / farm.groupSize} /> : <Dash />);

const TopDropsCell = ({ farm }: TopDropsCellProps) => {
  const { findItemName } = useNames();
  return <TopItems items={farm.topItems.map((itemId) => ({ itemId, title: findItemName(itemId) }))} />;
};

const helper = createColumnHelper<BoardFeatures, DungeonFarm>();

/** A column for one part of a run's gold. */
const createPartColumn = (id: string, header: string, findCopper: (farm: DungeonFarm) => number) =>
  helper.accessor(findCopper, {
    ...LARGEST_FIRST,
    id,
    header,
    cell: ({ row, getValue }) => <ShareCell farm={row.original} copper={getValue()} />,
    meta: { className: classes.part, placeholder: [48] },
  });

const DUNGEON_COLUMNS = helper.columns([
  helper.display(RANK_COLUMN),
  helper.accessor('name', {
    ...ALPHABETICAL,
    id: 'name',
    header: 'Dungeon',
    cell: ({ row: { original: { name, dungeon } } }) => <><b>{name}</b><small>{formatDungeonLevels(dungeon.levels)}</small></>,
    meta: { cellClassName: cells.name, isLeft: true, placeholder: [150, 80] },
  }),
  helper.accessor('copperPerHour', {
    ...LARGEST_FIRST,
    id: 'gold',
    header: 'Gold / Hour',
    cell: ({ getValue }) => <Money amount={getValue()} isGoldOnly />,
    meta: { className: cells.gold, placeholder: [48] },
  }),
  helper.accessor('copperPerRun', {
    ...LARGEST_FIRST,
    id: 'run',
    header: 'Gold / Run',
    cell: ({ row, getValue }) => <ShareCell farm={row.original} copper={getValue()} />,
    meta: { placeholder: [48] },
  }),
  helper.accessor('secondsPerRun', {
    ...SMALLEST_FIRST,
    id: 'time',
    header: 'Run Time',
    cell: ({ getValue }) => formatDuration(getValue()),
    meta: { className: classes.time, placeholder: [40] },
  }),
  // These four add up to the gold of a run.
  createPartColumn('bosses', 'Bosses', ({ gold }) => gold.bosses),
  createPartColumn('trash', 'Trash', ({ gold }) => gold.trash),
  createPartColumn('coin', 'Coin', ({ gold }) => gold.coin),
  createPartColumn('objects', 'Chests & Ground', ({ gold }) => gold.chests + gold.groundLoot + gold.gathering),
  helper.display({
    id: 'drops',
    header: 'Top Drops',
    cell: ({ row }) => <TopDropsCell farm={row.original} />,
    meta: { className: classes.drops, isLeft: true, placeholder: [96] },
  }),
]);

const DUNGEON_SORTING = [{ id: 'gold', desc: true }];

export { DUNGEON_COLUMNS, DUNGEON_SORTING };
