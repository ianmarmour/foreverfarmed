// What the columns of every board have in common.
import { type Row, type RowData, createSortedRowModel, metaHelper, rowSortingFeature, tableFeatures } from '@tanstack/react-table';
import classes from './board.module.css';

/** How a column looks. */
interface ColumnLook {
  /** The class of its header and its cells. */
  readonly className?: string | undefined;
  /** The class of its cells. */
  readonly cellClassName?: string | undefined;
  readonly isLeft?: boolean;
  /** The widths in pixels of the bars that stand in its cells while the data loads, one below the other. */
  readonly placeholder: readonly number[];
}

const boardFeatures = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), columnMeta: metaHelper<ColumnLook>() });

/** The table features that the boards use. */
type BoardFeatures = typeof boardFeatures;

const compareNumbers = <Entry extends RowData>(first: Row<BoardFeatures, Entry>, second: Row<BoardFeatures, Entry>, columnId: string): number =>
  Number(first.getValue(columnId)) - Number(second.getValue(columnId));

const compareTexts = <Entry extends RowData>(first: Row<BoardFeatures, Entry>, second: Row<BoardFeatures, Entry>, columnId: string): number =>
  String(first.getValue(columnId)).localeCompare(String(second.getValue(columnId)));

/** Sorts a column by number, the largest first on the first click. */
const LARGEST_FIRST = { sortFn: compareNumbers, sortDescFirst: true } as const;
/** Sorts a column by number, the smallest first on the first click. */
const SMALLEST_FIRST = { sortFn: compareNumbers, sortDescFirst: false } as const;
/** Sorts a column by its text, from A to Z on the first click. */
const ALPHABETICAL = { sortFn: compareTexts, sortDescFirst: false } as const;

/** The ID of the column that counts the rows. */
const RANK = 'rank';
const RANK_COLUMN = { id: RANK, header: '#', meta: { className: classes.rank, isLeft: true, placeholder: [12] } };

const joinCellClasses = (look: ColumnLook | undefined): string =>
  [look?.isLeft && classes.left, look?.className, look?.cellClassName].filter(Boolean).join(' ');

export { ALPHABETICAL, LARGEST_FIRST, RANK, RANK_COLUMN, SMALLEST_FIRST, boardFeatures, joinCellClasses };
export type { BoardFeatures, ColumnLook };
