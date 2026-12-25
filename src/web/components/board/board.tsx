import { type ColumnDef, FlexRender, type Row, type RowData, type SortingState, useTable } from '@tanstack/react-table';
import { useDeferredValue, useState } from 'react';
import { formatCount } from '../../text/numbers.ts';
import { BoardHeader } from './board-header.tsx';
import classes from './board.module.css';
import { type BoardFeatures, RANK, boardFeatures, joinCellClasses } from './columns.ts';

/** Props of {@link Board}. */
interface BoardProps<Entry extends RowData> {
  readonly columns: ColumnDef<BoardFeatures, Entry>[];
  /** The entries in the order that breaks ties. */
  readonly entries: readonly Entry[];
  readonly defaultSorting: SortingState;
  /** What the entries are a search result of. When it changes, the board is back to its first rows. */
  readonly pageKey: string;
  readonly emptyText: string;
  readonly className?: string | undefined;
  readonly getId: (entry: Entry) => string;
  readonly onOpen: (entry: Entry) => void;
}

/** Props of {@link BoardRow}. */
interface BoardRowProps<Entry extends RowData> {
  readonly row: Row<BoardFeatures, Entry>;
  /** Its place on the board, from 1. */
  readonly rank: number;
  readonly onOpen: (entry: Entry) => void;
}

const PAGE_ROWS = 100;
/** What a screen holds. These rows show first, and the rest of the page follows. */
const SCREEN_ROWS = 25;

/** How many rows are shown. It starts over when `pageKey` changes. */
const usePageSize = (pageKey: string) => {
  const [page, setPage] = useState({ key: pageKey, size: PAGE_ROWS });
  const size = page.key === pageKey ? page.size : PAGE_ROWS;
  return { size, showMore: () => setPage({ key: pageKey, size: size + PAGE_ROWS }) };
};

const BoardRow = <Entry extends RowData>({ row, rank, onOpen }: BoardRowProps<Entry>) => (
  <tr onClick={() => onOpen(row.original)}>
    {row.getAllCells().map((cell) => (
      <td key={cell.id} className={joinCellClasses(cell.column.columnDef.meta)}>{cell.column.id === RANK ? rank : <FlexRender cell={cell} />}</td>
    ))}
  </tr>
);

/** A ranked table. A click on a header sorts by it, and a click on a row opens it. */
const Board = <Entry extends RowData>({ columns, entries, defaultSorting, pageKey, emptyText, className = '', getId, onOpen }: BoardProps<Entry>) => {
  const { size, showMore } = usePageSize(pageKey);
  const rowsShown = useDeferredValue(size, SCREEN_ROWS);
  const table = useTable({
    features: boardFeatures,
    columns,
    data: entries,
    getRowId: getId,
    initialState: { sorting: defaultSorting },
    enableSortingRemoval: false,
    enableMultiSort: false,
  });
  const { rows } = table.getRowModel();
  return (
    <>
      <div className={classes.frame}>
        <table className={`${classes.board} ${className}`}>
          <BoardHeader table={table} />
          <tbody>
            {rows.slice(0, rowsShown).map((row, index) => <BoardRow key={row.id} row={row} rank={index + 1} onOpen={onOpen} />)}
            {rows.length === 0 && <tr><td className={classes.empty} colSpan={columns.length}>{emptyText}</td></tr>}
          </tbody>
        </table>
      </div>
      {rows.length > size && <button className={classes.more} type="button" onClick={showMore}>Show more ({formatCount(rows.length - size)} left)</button>}
    </>
  );
};

export { Board };
