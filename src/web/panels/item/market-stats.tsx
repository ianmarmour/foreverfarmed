import type { ReactNode } from 'react';
import type { Listing } from '../../../schema/market.ts';
import { Money } from '../../components/money/money.tsx';
import { describeStock, findPriceRange } from '../../items/listing.ts';
import { formatCount } from '../../text/numbers.ts';
import classes from './item.module.css';

/** Props of {@link MarketStats}. */
interface MarketStatsProps {
  readonly listing: Listing;
  /** How many hours the price history covers. */
  readonly hours: number;
}

/** Props of {@link Stat}. */
interface StatProps {
  readonly label: string;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}

const Stat = ({ label, className, children }: StatProps) => <div><span>{label}</span><b className={className}>{children}</b></div>;

/** How well an item sells on the player's auction house. */
const MarketStats = ({ listing, hours }: MarketStatsProps) => {
  const stock = describeStock(listing);
  const { lowest, highest } = findPriceRange(listing);
  return (
    <div className={classes.stats}>
      <Stat label="Listed now">{formatCount(listing.unitsListed)}</Stat>
      <Stat label="Stock lasts"><span className={classes[stock.kind]}>{stock.text}</span></Stat>
      <Stat label="Sold / day (est.)">{formatCount(listing.unitsSoldPerDay)}</Stat>
      <Stat label="Gold / day (est.)" className={classes.gold}><Money amount={listing.tradedPerDay} isGoldOnly /></Stat>
      <Stat label={`Lowest price (${hours}h)`}><Money amount={lowest} /></Stat>
      <Stat label={`Highest price (${hours}h)`}><Money amount={highest} /></Stat>
    </div>
  );
};

export { MarketStats };
