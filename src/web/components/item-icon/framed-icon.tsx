import { useItems } from '../../providers/shared-data.tsx';
import { ItemIcon } from './item-icon.tsx';
import classes from './item-icon.module.css';
import { findQualityColor } from './quality.ts';

/** Props of {@link FramedIcon}. */
interface FramedIconProps {
  readonly itemId: number;
  readonly size: number;
  readonly title: string;
}

/** An item's picture in a frame with the color of its quality. */
const FramedIcon = ({ itemId, size, title }: FramedIconProps) => (
  <span className={classes.frame} style={{ color: findQualityColor(useItems().get(itemId)) }} title={title}>
    <ItemIcon itemId={itemId} size={size} />
  </span>
);

export { FramedIcon };
