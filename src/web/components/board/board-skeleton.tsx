import { type ColumnDef, type RowData, type SortingState, useTable } from '@tanstack/react-table';
import { BoardHeader } from './board-header.tsx';
import classes from './board.module.css';
import { type BoardFeatures, type ColumnLook, boardFeatures, joinCellClasses } from './columns.ts';

/** Props of {@link BoardSkeleton}. */
interface BoardSkeletonProps<Entry extends RowData> {
  readonly columns: ColumnDef<BoardFeatures, Entry>[];
  readonly defaultSorting: SortingState;
  readonly className?: string | undefined;
}

/** Props of {@link SkeletonCell}. */
interface SkeletonCellProps {
  readonly look: ColumnLook | undefined;
}

/** Enough to fill a tall screen. */
const ROWS = 30;

const SkeletonCell = ({ look }: SkeletonCellProps) => (
  <td className={joinCellClasses(look)}>
    {look?.placeholder.map((width) => <i key={width} style={{ width, marginLeft: look.isLeft ? undefined : 'auto' }} />)}
  </td>
);

/** Stands in for a board while its data loads, with every column at its place. */
const BoardSkeleton = <Entry extends RowData>({ columns, defaultSorting, className = '' }: BoardSkeletonProps<Entry>) => {
  const table = useTable({ features: boardFeatures, columns, data: [], initialState: { sorting: defaultSorting } });
  return (
    <div className={`${classes.frame} ${classes.skeleton}`}>
      <table className={`${classes.board} ${className}`} aria-busy="true">
        <BoardHeader table={table} />
        <tbody>
          {Array.from({ length: ROWS }, (_, position) => (
            <tr key={position}>{columns.map(({ id, meta }) => <SkeletonCell key={id} look={meta} />)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export { BoardSkeleton };
