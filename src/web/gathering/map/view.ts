// Which part of a zone's map is on show.
import { LINE_UNITS } from './route.ts';
import type { LinePoint } from './line.ts';

/** A place on the zone map, in percent of its width and height. */
interface MapSpot {
  readonly x: number;
  readonly y: number;
}

/** The part of the map on show: the map is `zoom` times as large as its frame, and `x`, `y` is at the frame's top left corner. */
interface MapView extends MapSpot {
  readonly zoom: number;
}

const CLOSEST = 40;
/** The most that a small loop is zoomed in when it opens. */
const CLOSEST_FIT = 8;
/** How much larger than the loop the view of it is, and by how many percent of the map at least. */
const FIT_MARGIN = { factor: 1.25, least: 2 } as const;
const MIDDLE: MapSpot = { x: 0.5, y: 0.5 };
const PERCENT = LINE_UNITS / 100;

const limit = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/** The view with a place in its middle. */
const centerView = (zoom: number, { x, y }: MapSpot): MapView => ({ zoom, x: x - 50 / zoom, y: y - 50 / zoom });

/** The place in the middle of a view. */
const findCenter = ({ zoom, x, y }: MapView): MapSpot => ({ x: x + 50 / zoom, y: y + 50 / zoom });

/** The view of a whole loop. */
const fitView = (points: readonly LinePoint[]): MapView => {
  if (points.length === 0) return { zoom: 1, x: 0, y: 0 };
  const [left, right, top, bottom] = [
    points.reduce((least, { x }) => Math.min(least, x), Infinity) / PERCENT,
    points.reduce((most, { x }) => Math.max(most, x), -Infinity) / PERCENT,
    points.reduce((least, { y }) => Math.min(least, y), Infinity) / PERCENT,
    points.reduce((most, { y }) => Math.max(most, y), -Infinity) / PERCENT,
  ];
  const size = Math.max(right - left, bottom - top) * FIT_MARGIN.factor + FIT_MARGIN.least;
  return centerView(limit(100 / size, 1, CLOSEST_FIT), { x: (left + right) / 2, y: (top + bottom) / 2 });
};

/**
 * Keeps a view on the map. Zoomed out all the way, it is the view of the loop, because the rest of the zone has nothing to
 * show. `canLeave` lets it go half its size past the edges, so that a rider there stays in the middle.
 */
const limitView = (view: MapView, fit: MapView, canLeave: boolean): MapView => {
  const isOut = view.zoom <= fit.zoom * 1.0001;
  const { zoom: wanted, x, y } = isOut ? fit : view;
  const zoom = limit(wanted, 1, CLOSEST);
  const past = canLeave && !isOut ? 50 / zoom : 0;
  return { zoom, x: limit(x, -past, 100 - 100 / zoom + past), y: limit(y, -past, 100 - 100 / zoom + past) };
};

/** Zooms in by a factor. The place at `spot`, in shares of the frame, stays where it is. */
const zoomView = ({ zoom, x, y }: MapView, factor: number, spot: MapSpot = MIDDLE): MapView => {
  const next = limit(zoom * factor, 1, CLOSEST);
  return { zoom: next, x: x + (spot.x * 100) / zoom - (spot.x * 100) / next, y: y + (spot.y * 100) / zoom - (spot.y * 100) / next };
};

export { CLOSEST, PERCENT, centerView, findCenter, fitView, limitView, zoomView };
export type { MapSpot, MapView };
