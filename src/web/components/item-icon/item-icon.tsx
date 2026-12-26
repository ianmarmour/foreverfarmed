import type { CSSProperties } from 'react';
import type { IconSheets } from '../../../schema/catalog.ts';
import { useIcons, useItems } from '../../providers/shared-data.tsx';
import classes from './item-icon.module.css';

/** Props of {@link ItemIcon}. */
interface ItemIconProps {
  readonly itemId: number;
  /** Pixels along each side. */
  readonly size: number;
}

/** Shows only the part of a sheet with this picture. */
const findBackground = ({ columns, sheets, spots }: IconSheets, icon: string | null | undefined, size: number): CSSProperties => {
  const spot = icon ? spots[icon] : undefined;
  if (!spot) return {};
  const left = (spot.position % columns) * size;
  const top = Math.floor(spot.position / columns) * size;
  return { background: `url(/data/icons/${sheets[spot.sheet]}) -${left}px -${top}px / ${columns * size}px auto no-repeat` };
};

/** An item's picture, or an empty box when it has none. */
const ItemIcon = ({ itemId, size }: ItemIconProps) => {
  const icon = useItems().get(itemId)?.icon;
  const background = findBackground(useIcons(), icon, size);
  return <span className={classes.icon} style={{ width: size, height: size, ...background }} />;
};

export { ItemIcon };
