// What a gatherer sees on the way. The minimap shows the nodes close by, and the gatherer leaves the line only for those.

/** A place in yards, counted from the corner of the zone map. */
type YardPlace = readonly [x: number, y: number];

/** A site in sight of a way, and the seconds that it takes to go there and back to the line. */
interface Detour {
  /** The site's index in the field's `sites`. */
  readonly site: number;
  readonly seconds: number;
}

/** A way between two sites, and the sites that may be in sight of it. */
interface Way {
  readonly from: number;
  readonly to: number;
  /** The line of the way, in hundredths of a percent of the map. */
  readonly line: readonly number[];
  /** The width and the height of a hundredth of a percent, in yards. */
  readonly scale: YardPlace;
  readonly places: readonly YardPlace[];
  readonly candidates: readonly number[];
  readonly measureBetween: (first: number, second: number) => number;
  readonly speed: number;
}

/** Yards at which the minimap shows a node, as GatherMate2 has it. */
const SIGHT = 100;

/** Creates a function that measures the square of the yards from a place to the closest part of a line. */
const createLineMeter = (points: readonly YardPlace[]): ((place: YardPlace) => number) => {
  const parts = points.slice(1).map((end, index) => {
    const [startX, startY] = points[index] ?? end;
    const [across, down] = [end[0] - startX, end[1] - startY];
    return { startX, startY, across, down, square: across * across + down * down || 1 };
  });
  return ([x, y]) => {
    let least = Infinity;
    for (const { startX, startY, across, down, square } of parts) {
      const share = Math.max(0, Math.min(1, ((x - startX) * across + (y - startY) * down) / square));
      least = Math.min(least, (startX + share * across - x) ** 2 + (startY + share * down - y) ** 2);
    }
    return least;
  };
};

const createPoints = ({ from, to, line, scale: [width, height], places }: Way): readonly YardPlace[] => {
  const [start, end] = [places[from], places[to]];
  const middle = line.flatMap((x, index): readonly YardPlace[] => (index % 2 === 0 ? [[x * width, (line[index + 1] ?? 0) * height]] : []));
  return [...(start ? [start] : []), ...middle, ...(end ? [end] : [])];
};

/**
 * Finds the sites in sight of a way. A detour takes at least as long as the ways to the site and back add, and at least as
 * long as bending off to it from where it comes into sight.
 */
const findWaySites = (way: Way): readonly Detour[] => {
  const { from, to, places, candidates, measureBetween, speed } = way;
  const points = createPoints(way);
  const measureLine = createLineMeter(points);
  const [columns, rows] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [west, east] = [Math.min(...columns) - SIGHT, Math.max(...columns) + SIGHT];
  const [north, south] = [Math.min(...rows) - SIGHT, Math.max(...rows) + SIGHT];
  return candidates.flatMap((site): readonly Detour[] => {
    const place = places[site];
    if (!place || place[0] < west || place[0] > east || place[1] < north || place[1] > south) return [];
    const square = measureLine(place);
    if (square >= SIGHT * SIGHT) return [];
    if (site === from || site === to) return [{ site, seconds: 0 }];
    const added = measureBetween(from, site) + measureBetween(site, to) - measureBetween(from, to);
    const bend = (2 * (SIGHT - Math.sqrt(SIGHT * SIGHT - square))) / speed;
    return [{ site, seconds: Math.max(0, added, bend) }];
  });
};

export { SIGHT, findWaySites };
export type { Detour, YardPlace };
