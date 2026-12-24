// Turns places on a zone's map, in percent, into yards in the game world.

/** The edges of a zone map in world yards: south, east, north, and west. The game counts up to the north and the west. */
type ZoneBox = readonly [south: number, east: number, north: number, west: number];

/** The yards that one percent of a map covers. */
interface MapScale {
  readonly across: number;
  readonly down: number;
}

/** A place on a zone map, in percent from its left and top edge. */
interface MapPlace {
  readonly x: number;
  readonly y: number;
}

/** A place in the world, in yards. */
interface WorldPlace {
  readonly north: number;
  readonly west: number;
}

const measureScale = ([south, east, north, west]: ZoneBox): MapScale => ({ across: (west - east) / 100, down: (north - south) / 100 });

const findWorldPlace = (box: ZoneBox, { x, y }: MapPlace): WorldPlace => {
  const { across, down } = measureScale(box);
  return { north: box[2] - y * down, west: box[3] - x * across };
};

/** The yards between two places on the same map. */
const measureDistance = ({ across, down }: MapScale, first: MapPlace, second: MapPlace): number =>
  Math.hypot((first.x - second.x) * across, (first.y - second.y) * down);

const isInside = ([south, east, north, west]: ZoneBox, place: WorldPlace): boolean =>
  place.north >= south && place.north <= north && place.west >= east && place.west <= west;

export { findWorldPlace, isInside, measureDistance, measureScale };
export type { MapPlace, MapScale, WorldPlace, ZoneBox };
