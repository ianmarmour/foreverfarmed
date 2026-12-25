import type { ReactNode } from 'react';
import classes from './board.module.css';

/** Props of {@link BoardTools}. */
interface BoardToolsProps {
  /** The filters, the settings, and the search box. */
  readonly children: ReactNode;
  /** A note under them, such as that something is still loading. */
  readonly note?: string | undefined;
}

/** The bar above a board. */
const BoardTools = ({ children, note }: BoardToolsProps) => (
  <>
    <div className={classes.tools}>{children}</div>
    {note !== undefined && <p className={classes.note}>{note}</p>}
  </>
);

export { BoardTools };
