import type { ReactNode } from 'react';
import classes from './badge.module.css';

/** What a badge's color says: gold for elites, silver for rares, red for bosses, blue for faction NPCs, gray for the rest. */
type BadgeColor = 'gold' | 'silver' | 'red' | 'blue' | 'gray';

/** Props of {@link Badge}. */
interface BadgeProps {
  readonly color: BadgeColor;
  readonly children: ReactNode;
}

const Badge = ({ color, children }: BadgeProps) => <span className={`${classes.badge} ${classes[color]}`}>{children}</span>;

export { Badge };
export type { BadgeColor };
