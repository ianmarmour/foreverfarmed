import { FlexRender, type Header, type RowData, type Table } from '@tanstack/react-table';
import classes from './board.module.css';
import type { BoardFeatures } from './columns.ts';

/** Props of {@link BoardHeader}. */
interface BoardHeaderProps<Entry extends RowData> {
  readonly table: Pick<Table<BoardFeatures, Entry>, 'getFlatHeaders'>;
}

/** Props of {@link HeaderCell}. */
interface HeaderCellProps<Entry extends RowData> {
  readonly header: Header<BoardFeatures, Entry>;
}

const SORT_NAMES = { asc: 'ascending', desc: 'descending' } as const;

const HeaderCell = <Entry extends RowData>({ header }: HeaderCellProps<Entry>) => {
  const { column } = header;
  const { isLeft, className } = column.columnDef.meta ?? {};
  const direction = column.getIsSorted();
  return (
    <th
      className={[isLeft && classes.left, !column.getCanSort() && classes.fixed, className].filter(Boolean).join(' ')}
      aria-sort={direction ? SORT_NAMES[direction] : undefined}
      onClick={column.getToggleSortingHandler()}
    >
      <FlexRender header={header} />
    </th>
  );
};

/** The names of a board's columns. A click sorts by one, and another click turns the order around. */
const BoardHeader = <Entry extends RowData>({ table }: BoardHeaderProps<Entry>) => (
  <thead>
    <tr>{table.getFlatHeaders().map((header) => <HeaderCell key={header.id} header={header} />)}</tr>
  </thead>
);

export { BoardHeader };
