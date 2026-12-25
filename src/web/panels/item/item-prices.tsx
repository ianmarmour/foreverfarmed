import type { Item } from '../../../schema/item.ts';
import type { Listing } from '../../../schema/market.ts';
import { Dash } from '../../components/dash/dash.tsx';
import { Money } from '../../components/money/money.tsx';
import { formatClock } from '../../text/time.ts';
import { Figure, Figures } from '../parts/figures.tsx';
import classes from './item.module.css';

/** Props of {@link ItemPrices}. */
interface ItemPricesProps {
  readonly item: Item;
  readonly listing: Listing;
}

/** Props of {@link PriceChange}. */
interface PriceChangeProps {
  readonly listing: Listing;
}

/** How much the price changed in a day, or when the item was last listed. */
const PriceChange = ({ listing: { price, change, lastSeen } }: PriceChangeProps) => {
  if (!price) return <Dash>not listed{lastSeen !== null && `, last seen ${formatClock(lastSeen)} UTC`}</Dash>;
  if (change === null) return <span className={classes.new}>new</span>;
  if (change === 0) return <Dash>0.0%</Dash>;
  return <span className={change > 0 ? classes.up : classes.down}>{change > 0 ? '+' : '−'}{Math.abs(change).toFixed(1)}%</span>;
};

/** What a vendor and the auction house pay for an item. */
const ItemPrices = ({ item: { vendorPrice }, listing }: ItemPricesProps) => (
  <Figures areCoins>
    <Figure label="Vendor Price"><Money amount={vendorPrice || null} /></Figure>
    <Figure label="Auction Price" title="Average of the cheapest 15% of units listed" more={<PriceChange listing={listing} />}><Money amount={listing.price} /></Figure>
  </Figures>
);

export { ItemPrices };
