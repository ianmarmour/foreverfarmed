import type { Listing } from '../../../schema/market.ts';
import { formatMoney } from '../../text/money.ts';
import { formatCount } from '../../text/numbers.ts';
import { formatDayAndClock } from '../../text/time.ts';
import { CHART, type ChartShapes, drawChart } from './chart-shapes.ts';
import classes from './price-chart.module.css';

/** Props of {@link PriceChart}. */
interface PriceChartProps {
  /** When each price is from, in Unix seconds. */
  readonly times: readonly number[];
  readonly listing: Listing;
}

/** Props of {@link ChartMarks}. */
interface ChartMarksProps {
  readonly shapes: ChartShapes;
}

const formatTime = (time: number | undefined): string => (time === undefined ? '' : `${formatDayAndClock(time)} UTC`);

/** The lines, the bars, and the prices beside them. */
const ChartMarks = ({ shapes: { bars, line, area, dots, levels } }: ChartMarksProps) => (
  <>
    <defs>
      <linearGradient id="price-fill" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="var(--gold)" stopOpacity=".28" />
        <stop offset="1" stopColor="var(--gold)" stopOpacity="0" />
      </linearGradient>
    </defs>
    {levels.map(({ y, price }, index) => (
      <g key={index}>
        <line x1={CHART.left} x2={CHART.right} y1={y} y2={y} />
        <text x={CHART.left - 8} y={y + 3} textAnchor="end">{formatMoney(price)}</text>
      </g>
    ))}
    {bars.map((bar) => <rect key={bar.x} {...bar} fill="var(--line2)" />)}
    {area !== null && <path d={area} fill="url(#price-fill)" />}
    <path d={line} fill="none" stroke="var(--gold)" strokeWidth="1.8" strokeLinejoin="round" />
    {dots.map(({ x, y }) => <circle key={x} cx={x} cy={y} r="3" fill="var(--gold)" />)}
  </>
);

/** An item's price and the units listed, hour by hour. */
const PriceChart = ({ times, listing: { priceHistory, listedHistory } }: PriceChartProps) => {
  const shapes = drawChart({ prices: priceHistory, listed: listedHistory });
  return (
    <>
      <svg className={classes.chart} viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label="Price and listings history">
        <ChartMarks shapes={shapes} />
        <text x={CHART.left} y={CHART.height - 6}>{formatTime(times[0])}</text>
        <text x={CHART.right} y={CHART.height - 6} textAnchor="end">{formatTime(times.at(-1))}</text>
        {shapes.hours.map((hour, index) => (
          <rect key={hour.x} className={classes.hour} {...hour}>
            <title>{`${formatTime(times[index])} · ${formatMoney(priceHistory[index] ?? null)} · ${formatCount(listedHistory[index] ?? 0)} listed`}</title>
          </rect>
        ))}
      </svg>
      <div className={classes.legend}>
        <span><i className={classes.price} />Auction price</span>
        <span><i className={classes.listed} />Units listed</span>
      </div>
    </>
  );
};

export { PriceChart };
