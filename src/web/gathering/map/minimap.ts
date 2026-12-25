// The game's minimap pictures, which blend in over the zone map up close.
import type { ZoneNodes } from '../../../schema/gathering.ts';
import type { MapSpot, MapView } from './view.ts';

/** A square part of the zone map, in percent of it. */
interface MapArea extends MapSpot {
  readonly span: number;
}

/** One of the pictures, and the part of the zone map that it covers. */
interface MinimapTile extends MapSpot {
  /** Its file name, such as `31_48`. */
  readonly name: string;
  readonly width: number;
  readonly height: number;
}

/** The minimap starts to show at this zoom, and shows fully at twice as much. */
const FIRST_ZOOM = 2.5;
const FULL_OPACITY = 0.92;
/** The pictures of a continent are 64 by 64 squares of this many yards, around its middle. */
const TILE_YARDS = 1600 / 3;
const MIDDLE_TILE = 32;
/** Percent of the zone map around an area whose pictures are loaded too. */
const MARGIN = 1;

const findOpacity = (zoom: number): number => Math.min(FULL_OPACITY, Math.max(0, (zoom - FIRST_ZOOM) / FIRST_ZOOM));

/** The area to draw for a view: as much again on each side, so that moving the map a little needs no new picture. */
const findArea = ({ zoom, x, y }: MapView): MapArea => {
  const span = Math.min(100, 300 / zoom);
  const place = (start: number): number => Math.min(100 - span, Math.max(0, start - 100 / zoom));
  return { span, x: place(x), y: place(y) };
};

/** Whether an area has all of a view in it. */
const hasView = (area: MapArea, { zoom, x, y }: MapView): boolean => {
  const covers = (start: number, from: number): boolean =>
    Math.max(0, from) >= start - 0.01 && Math.min(100, from + 100 / zoom) <= start + area.span + 0.01;
  return covers(area.x, x) && covers(area.y, y);
};

/** The numbers of the pictures that some yards of a continent are on. Yards count up to the north and the west. */
const listNumbers = (most: number, least: number): number[] => {
  const first = Math.floor(MIDDLE_TILE - most / TILE_YARDS);
  return Array.from({ length: Math.floor(MIDDLE_TILE - least / TILE_YARDS) - first + 1 }, (_, index) => first + index);
};

/** The pictures of an area. */
const listTiles = ({ x, y, span }: MapArea, [minNorth, minWest, maxNorth, maxWest]: ZoneNodes['box']): MinimapTile[] => {
  const [width, height] = [maxWest - minWest, maxNorth - minNorth];
  const columns = listNumbers(maxWest - ((x - MARGIN) / 100) * width, maxWest - ((x + span + MARGIN) / 100) * width);
  const rows = listNumbers(maxNorth - ((y - MARGIN) / 100) * height, maxNorth - ((y + span + MARGIN) / 100) * height);
  return columns.flatMap((column) => rows.map((row) => ({
    name: `${column}_${row}`,
    x: ((maxWest - (MIDDLE_TILE - column) * TILE_YARDS) / width) * 100,
    y: ((maxNorth - (MIDDLE_TILE - row) * TILE_YARDS) / height) * 100,
    width: (TILE_YARDS / width) * 100,
    height: (TILE_YARDS / height) * 100,
  })));
};

export { FIRST_ZOOM, findArea, findOpacity, hasView, listTiles };
export type { MapArea, MinimapTile };
