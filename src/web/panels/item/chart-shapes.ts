// The shapes of the price chart: a line for the price above bars for the units listed, one point an hour.

/** What a chart shows, each list with one entry an hour. */
interface ChartData {
  readonly prices: readonly (number | null)[];
  readonly listed: readonly number[];
}

/** A place on the chart. */
interface ChartPoint {
  readonly x: number;
  readonly y: number;
}

/** A bar on the chart. */
interface ChartBar extends ChartPoint {
  readonly width: number;
  readonly height: number;
}

/** A line across the chart, and the price it stands for. */
interface PriceLevel {
  readonly y: number;
  readonly price: number;
}

/** Everything to draw. */
interface ChartShapes {
  readonly bars: readonly ChartBar[];
  /** The path of the price line. */
  readonly line: string;
  /** The path of the area under the line, or null when there is only one price. */
  readonly area: string | null;
  /** The points of a line that is too short to see without them. */
  readonly dots: readonly ChartPoint[];
  readonly levels: readonly PriceLevel[];
  /** A column for each hour, where hovering tells more. */
  readonly hours: readonly ChartBar[];
}

/** The chart's size, and where the plot is on it. */
const CHART = { width: 600, height: 250, left: 64, right: 590, top: 12, bottom: 224 };
const PLOT_WIDTH = CHART.right - CHART.left;
const PLOT_HEIGHT = CHART.bottom - CHART.top;
/** The parts of the plot's height for the line and for the bars. */
const LINE_SHARE = 0.72;
const BAR_SHARE = 0.22;
const LINE_BOTTOM = CHART.top + PLOT_HEIGHT * LINE_SHARE;
const WIDEST_BAR = 12;
/** Lines with fewer points show their dots. */
const FEW_POINTS = 6;

const roundTenth = (value: number): number => Number(value.toFixed(1));

const findX = (hour: number, count: number): number => CHART.left + (count > 1 ? (hour / (count - 1)) * PLOT_WIDTH : PLOT_WIDTH / 2);

/** The prices that the bottom and the top of the plot stand for, with some room around the known ones. */
const findPriceRange = (prices: readonly number[]) => {
  const lowest = Math.min(...prices);
  const highest = Math.max(...prices);
  const [low, high] = lowest === highest ? [lowest * 0.95, highest * 1.05] : [lowest, highest];
  const room = (high - low) * 0.12;
  return { low: Math.max(0, low - room), high: high + room, room };
};

const drawBars = (listed: readonly number[], count: number): readonly ChartBar[] => {
  const most = Math.max(1, ...listed);
  const width = Math.max(2, Math.min(WIDEST_BAR, (PLOT_WIDTH / count) * 0.6));
  return listed.map((units, hour) => {
    const height = (units / most) * PLOT_HEIGHT * BAR_SHARE;
    return { x: roundTenth(findX(hour, count) - width / 2), y: roundTenth(CHART.bottom - height), width: roundTenth(width), height: roundTenth(height) };
  }).filter(({ height }) => height > 0);
};

const drawHours = (count: number): readonly ChartBar[] =>
  Array.from({ length: count }, (_, hour) => {
    const start = hour === 0 ? CHART.left : (findX(hour - 1, count) + findX(hour, count)) / 2;
    const end = hour === count - 1 ? CHART.right : (findX(hour, count) + findX(hour + 1, count)) / 2;
    return { x: roundTenth(start), y: CHART.top, width: roundTenth(end - start), height: PLOT_HEIGHT };
  });

/** Draws a chart. There must be at least one price. */
const drawChart = ({ prices, listed }: ChartData): ChartShapes => {
  const count = prices.length;
  const { low, high, room } = findPriceRange(prices.filter((price) => price !== null));
  const findY = (price: number): number => roundTenth(LINE_BOTTOM - ((price - low) / (high - low)) * PLOT_HEIGHT * LINE_SHARE);
  const points = prices.flatMap((price, hour) => (price === null ? [] : [{ x: roundTenth(findX(hour, count)), y: findY(price) }]));
  const line = points.map(({ x, y }, index) => `${index > 0 ? 'L' : 'M'}${x} ${y}`).join('');
  return {
    bars: drawBars(listed, count),
    line,
    area: points.length > 1 ? `${line}L${points.at(-1)?.x} ${LINE_BOTTOM}L${points[0]?.x} ${LINE_BOTTOM}Z` : null,
    dots: points.length < FEW_POINTS ? points : [],
    levels: [high - room, (high + low) / 2, low + room].map((price) => ({ y: findY(price), price })),
    hours: drawHours(count),
  };
};

export { CHART, drawChart };
export type { ChartBar, ChartData, ChartPoint, ChartShapes, PriceLevel };
