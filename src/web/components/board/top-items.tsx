import { Dash } from '../dash/dash.tsx';
import { FramedIcon } from '../item-icon/framed-icon.tsx';
import classes from './cells.module.css';

/** An item in {@link TopItems}. */
interface TopItem {
  readonly itemId: number;
  /** What shows on hover. */
  readonly title: string;
}

/** Props of {@link TopItems}. */
interface TopItemsProps {
  readonly items: readonly TopItem[];
}

const ICON_SIZE = 28;

/** The pictures of the items that earn the most in a row of a board. */
const TopItems = ({ items }: TopItemsProps) => {
  if (items.length === 0) return <Dash />;
  return <div className={classes.icons}>{items.map(({ itemId, title }) => <FramedIcon key={itemId} itemId={itemId} size={ICON_SIZE} title={title} />)}</div>;
};

export { TopItems };
