import type { ReactNode } from 'react';
import classes from './parts.module.css';

/** Props of {@link Figures}. */
interface FiguresProps {
  /** Whether the amounts are money, whose coins line up at the right. */
  readonly areCoins?: boolean;
  /** Whether they stand beside each other where the panel is wide. */
  readonly isRow?: boolean;
  /** Each a {@link Figure}. */
  readonly children: ReactNode;
}

/** Props of {@link Figure}. */
interface FigureProps {
  readonly label: string;
  /** What shows on hover over the label. */
  readonly title?: string;
  /** What stands after the label. */
  readonly more?: ReactNode;
  readonly children: ReactNode;
}

/** The large figures at the top of a panel. */
const Figures = ({ areCoins = false, isRow = false, children }: FiguresProps) => (
  <div className={[classes.figures, areCoins && classes.coins, isRow && classes.figureRow].filter(Boolean).join(' ')}>{children}</div>
);

const Figure = ({ label, title, more, children }: FigureProps) => (
  <div className={classes.figure}>
    <span>{children}</span>
    <span className={classes.label} title={title}>{label}</span>
    <span className={classes.more}>{more}</span>
  </div>
);

export { Figure, Figures };
