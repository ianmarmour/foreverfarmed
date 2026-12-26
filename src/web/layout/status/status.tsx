import { useSuspenseQuery } from '@tanstack/react-query';
import { lootVersionQuery } from '../../files/data.ts';
import { createMarketQuery } from '../../mobs/farms.ts';
import { useShownHouse } from '../../providers/market.tsx';
import { useNow } from '../../providers/now.ts';
import { formatAge, formatClock } from '../../text/time.ts';
import classes from './status.module.css';

/** Props of {@link StatusTime}. */
interface StatusTimeProps {
  readonly label: string;
  /** A Unix time. */
  readonly time: number;
  readonly now: number;
  readonly title?: string;
}

/** Blizzard publishes auctions every hour, so older ones mean that something is wrong. */
const STALE_SECONDS = 2 * 3600;

const StatusTime = ({ label, time, now, title }: StatusTimeProps) => (
  <span className={classes.time} title={title}>
    {label}: <b>{formatClock(time)} UTC</b> <span className={classes.age}>({formatAge(time, now)})</span>
  </span>
);

/** Shows how fresh the prices and the loot tables are. */
const Status = () => {
  const { prices } = useSuspenseQuery(createMarketQuery(useShownHouse().houseKey)).data;
  const { build, builtAt, forever } = useSuspenseQuery(lootVersionQuery).data;
  const now = useNow();
  const isStale = now - prices.time > STALE_SECONDS;
  return (
    <div className={classes.status}>
      <span className={`${classes.pulse} ${isStale ? classes.stale : ''}`} />
      <StatusTime label="Auction Data" time={prices.time} now={now} />
      <StatusTime label="Drop Data" time={forever.recordedUntil || builtAt} now={now} title={`Loot tables for ${build}`} />
    </div>
  );
};

/** Stands in for {@link Status} until the prices are here. */
const LoadingStatus = () => (
  <div className={classes.status}>
    <span className={classes.pulse} />
    <span className={classes.time}>Loading the market…</span>
  </div>
);

/** Stands in for {@link Status} when the prices couldn't be loaded. */
const MissingStatus = () => (
  <div className={classes.status}>
    <span className={`${classes.pulse} ${classes.stale}`} />
    <span className={classes.time}>Couldn't load the market data. Try again in a minute.</span>
  </div>
);

export { LoadingStatus, MissingStatus, Status };
