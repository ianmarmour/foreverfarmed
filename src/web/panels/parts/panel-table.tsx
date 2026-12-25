import type { ReactNode } from 'react';
import classes from './panel-table.module.css';

/** Props of {@link PanelTable}. */
interface PanelTableProps {
  /** The class that sets the widths of the columns, for its header and its rows. */
  readonly className: string | undefined;
  /** The names of the columns. Each can say more on hover. */
  readonly headers: readonly (string | PanelHeader)[];
  /** The rows, each with the classes from {@link joinRowClasses}. */
  readonly children: ReactNode;
}

/** The name of a column that says more on hover. */
interface PanelHeader {
  readonly text: string;
  readonly title: string;
}

/** How a row looks. */
interface RowLook {
  /** Whether it matters less than the others. */
  readonly isFaded?: boolean;
  readonly isMarked?: boolean;
  readonly isTotal?: boolean;
  /** Whether it opens something. */
  readonly isLink?: boolean;
  /** Whether it is a button that shows more rows. */
  readonly isUnfold?: boolean;
}

const joinRowClasses = (className: string | undefined, { isFaded, isMarked, isTotal, isLink, isUnfold }: RowLook = {}): string =>
  [
    classes.row,
    className,
    isFaded && classes.faded,
    isMarked && classes.marked,
    isTotal && classes.total,
    isLink && classes.link,
    isUnfold && classes.unfold,
  ].filter(Boolean).join(' ');

const describeHeader = (header: string | PanelHeader): Partial<PanelHeader> => (typeof header === 'string' ? { text: header } : header);

/** A small table in a panel. */
const PanelTable = ({ className, headers, children }: PanelTableProps) => (
  <div className={classes.table}>
    <div className={`${classes.header} ${className}`}>{headers.map(describeHeader).map(({ text, title }) => <span key={text} title={title}>{text}</span>)}</div>
    {children}
  </div>
);

export { PanelTable, joinRowClasses };
export type { RowLook };
