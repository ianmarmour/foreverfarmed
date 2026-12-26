import { useTooltip } from '../../providers/catalog.ts';
import { useNames } from '../../providers/shared-data.tsx';
import classes from './item.module.css';

/** Props of {@link ItemTooltip}. */
interface ItemTooltipProps {
  readonly itemId: number;
}

/** What the game says about an item when the mouse is over it, or nothing when Blizzard has no tooltip for it. */
const ItemTooltip = ({ itemId }: ItemTooltipProps) => {
  const lines = useTooltip(useNames().language, itemId);
  if (lines.length === 0) return null;
  return (
    <div className={classes.tooltip}>
      {lines.map(({ color, text, end }, index) => <div key={index} className={classes[color]}><span>{text}</span>{end && <span>{end}</span>}</div>)}
    </div>
  );
};

export { ItemTooltip };
