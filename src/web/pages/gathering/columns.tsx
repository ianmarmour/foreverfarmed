// The columns of the Herbing and Mining boards.
import { createColumnHelper } from '@tanstack/react-table';
import { HOUR } from '../../../domain/farm.ts';
import type { GatherLoop } from '../../../domain/loop.ts';
import type { Profession } from '../../../schema/gathering.ts';
import cells from '../../components/board/cells.module.css';
import { ALPHABETICAL, type BoardFeatures, LARGEST_FIRST, RANK_COLUMN, SMALLEST_FIRST } from '../../components/board/columns.ts';
import { TopItems } from '../../components/board/top-items.tsx';
import { Money } from '../../components/money/money.tsx';
import { formatLap } from '../../gathering/texts.ts';
import { WORDS } from '../../gathering/words.ts';
import { useNames } from '../../providers/shared-data.tsx';
import { formatCount } from '../../text/numbers.ts';
import classes from './gathering.module.css';

/** Props of the cells below. */
interface LoopCellProps {
  readonly loop: GatherLoop;
}

const TOP_ITEMS = 3;

const ZoneCell = ({ loop: { name, hour: { loop: { sitesInSight } } } }: LoopCellProps) => (
  <><b>{name}</b><small>{formatCount(sitesInSight)} spawn{sitesInSight === 1 ? '' : 's'}</small></>
);

const TopItemsCell = ({ loop: { items } }: LoopCellProps) => {
  const { findItemName } = useNames();
  return <TopItems items={items.slice(0, TOP_ITEMS).map(({ itemId }) => ({ itemId, title: findItemName(itemId) }))} />;
};

const helper = createColumnHelper<BoardFeatures, GatherLoop>();

const createLoopColumns = (profession: Profession) => helper.columns([
  helper.display(RANK_COLUMN),
  helper.accessor('name', {
    ...ALPHABETICAL,
    id: 'name',
    header: 'Location',
    cell: ({ row }) => <ZoneCell loop={row.original} />,
    meta: { cellClassName: cells.name, isLeft: true, placeholder: [130, 70] },
  }),
  helper.accessor('copperPerHour', {
    ...LARGEST_FIRST,
    id: 'gold',
    header: 'Gold / Hour',
    cell: ({ getValue }) => <Money amount={getValue()} isGoldOnly />,
    meta: { className: `${cells.gold} ${classes.gold}`, placeholder: [40] },
  }),
  helper.accessor(({ hour }) => (hour.nodesPerLap * HOUR) / hour.lapSeconds, {
    ...LARGEST_FIRST,
    id: 'nodes',
    header: WORDS[profession].nodesPerHour,
    cell: ({ getValue }) => formatCount(getValue()),
    meta: { className: classes.nodes, placeholder: [28] },
  }),
  helper.accessor(({ hour }) => hour.lapSeconds, {
    ...SMALLEST_FIRST,
    id: 'lap',
    header: 'Lap Duration',
    cell: ({ getValue }) => formatLap(getValue()),
    meta: { className: classes.lap, placeholder: [44] },
  }),
  helper.display({
    id: 'items',
    header: WORDS[profession].topItems,
    cell: ({ row }) => <TopItemsCell loop={row.original} />,
    meta: { className: classes.items, isLeft: true, placeholder: [96] },
  }),
  helper.accessor(({ hour }) => hour.loop.skill, {
    ...SMALLEST_FIRST,
    id: 'skill',
    header: 'Skill',
    meta: { className: classes.skill, placeholder: [24] },
  }),
]);

const LOOP_COLUMNS = { herbalism: createLoopColumns('herbalism'), mining: createLoopColumns('mining') } as const;
const LOOP_SORTING = [{ id: 'gold', desc: true }];

export { LOOP_COLUMNS, LOOP_SORTING };
