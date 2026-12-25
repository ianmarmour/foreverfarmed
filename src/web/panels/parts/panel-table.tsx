import type { ReactNode } from 'react';
import classes from './panel-table.module.css';

/** Props of {@link PanelTable}. */
interface PanelTableProps {
  /** The class that sets the widths of the columns, for its header and its rows. */
  readonly className: string | undefined;
  readonly headers: readonly string[];
  /** The rows, each with the classes from {@link joinRowClasses}. */
  readonly children: ReactNode;
}

/** How a row looks. */
interface RowLook {
  /** Whether it matters less than the others. */
  readonly isFaded?: boolean;
  readonly isMarked?: boolean;
  readonly isTotal?: boolean;
  /** Whether it opens something. */
  readonly isLink?: boolean;
}

const joinRowClasses = (className: string | undefined, { isFaded, isMarked, isTotal, isLink }: RowLook = {}): string =>
  [classes.row, className, isFaded && classes.faded, isMarked && classes.marked, isTotal && classes.total, isLink && classes.link].filter(Boolean).join(' ');

/** A small table in a panel. */
const PanelTable = ({ className, headers, children }: PanelTableProps) => (
  <div className={classes.table}>
    <div className={`${classes.header} ${className}`}>{headers.map((header) => <span key={header}>{header}</span>)}</div>
    {children}
  </div>
);

export { PanelTable, joinRowClasses };
export type { RowLook };
