import { ItemIcon } from '../../components/item-icon/item-icon.tsx';
import { findQualityColor } from '../../components/item-icon/quality.ts';
import { useItems } from '../../providers/catalog.ts';
import { useNames } from '../../providers/language.tsx';
import classes from './item-label.module.css';

/** Props of {@link ItemLabel}. */
interface ItemLabelProps {
  readonly itemId: number;
}

const ICON_SIZE = 22;

/** An item's picture and its name in the color of its quality. */
const ItemLabel = ({ itemId }: ItemLabelProps) => (
  <span className={classes.label}>
    <ItemIcon itemId={itemId} size={ICON_SIZE} />
    <b style={{ color: findQualityColor(useItems().get(itemId)) }}>{useNames().findItemName(itemId)}</b>
  </span>
);

export { ItemLabel };
