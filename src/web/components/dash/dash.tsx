import type { ReactNode } from 'react';
import classes from './dash.module.css';

/** Props of {@link Dash}. */
interface DashProps {
  /** What shows on hover, such as why nothing is known. */
  readonly title?: string;
  /** What stands in place of the dash. */
  readonly children?: ReactNode;
}

/** Stands where a value is missing. */
const Dash = ({ title, children = '—' }: DashProps) => <span className={classes.dash} title={title}>{children}</span>;

export { Dash };
