// Where the numbers of the pulls and the names of the bosses go, so that they cover as little as possible.
import type { ScreenPoint } from '../../maps/gestures.ts';
import type { Viewport } from './camera.ts';
import { measureDistance } from './shapes.ts';
import { findMean } from './timeline.ts';

/** A pull that wants a tag. */
interface TagWish {
  readonly pull: number;
  readonly isBoss: boolean;
  /** Whether the player points at it, so that it always gets a tag. */
  readonly isPointed: boolean;
  /** Its boss, or all of its mobs. */
  readonly points: readonly ScreenPoint[];
}

/** A pull's tag. */
interface PlacedTag extends ScreenPoint {
  readonly pull: number;
  readonly isBoss: boolean;
}

/** What tags have to fit between. */
interface TagSpace {
  /** Every mob. */
  readonly crowd: readonly ScreenPoint[];
  /** The radius of a tag, in pixels. */
  readonly size: number;
  /** How far the area of a pull reaches beyond its mobs. */
  readonly reach: number;
}

/** A name that belongs to a tag. */
interface NameWish extends ScreenPoint {
  readonly text: string;
  readonly width: number;
  /** Whether it shows even when it covers something. */
  readonly isPointed: boolean;
}

/** Where a name is written. */
interface PlacedName extends ScreenPoint {
  readonly text: string;
  readonly align: 'left' | 'right' | 'center';
}

/** A name's place, with the box that it takes. */
interface NameSpot extends PlacedName {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** What covering another tag counts, against one mob. */
const TAG_COST = 100;
const MOB_RADIUS = 11;
/** Half the height of a name, and half the width of a number. */
const HALF_LINE = 9;
/** What covering a boss counts, against one number. */
const BOSS_COST = 4;

const countNear = (points: readonly ScreenPoint[], spot: ScreenPoint, distance: number): number =>
  points.filter((point) => measureDistance(point, spot) < distance).length;

/** The entry with the lowest cost, and the first of equal ones. */
const findCheapest = <Entry>(entries: readonly Entry[], measureCost: (entry: Entry) => number): { readonly entry: Entry; readonly cost: number } | null =>
  entries.map((entry) => ({ entry, cost: measureCost(entry) })).toSorted((first, second) => first.cost - second.cost)[0] ?? null;

/** The middles of the four edges of a pull's area. */
const listEdges = (points: readonly ScreenPoint[], { size, reach }: TagSpace): readonly ScreenPoint[] => {
  const [columns, rows, out] = [points.map(({ x }) => x), points.map(({ y }) => y), reach + size * 0.6];
  const middle = { x: findMean(columns), y: findMean(rows) };
  return [
    { x: middle.x, y: Math.min(...rows) - out },
    { x: Math.max(...columns) + out, y: middle.y },
    { x: Math.min(...columns) - out, y: middle.y },
    { x: middle.x, y: Math.max(...rows) + out },
  ];
};

/** A boss has its tag on it, or just above when another one is there. */
const placeOnBoss = (points: readonly ScreenPoint[], taken: readonly ScreenPoint[], size: number): ScreenPoint => {
  const x = findMean(points.map((point) => point.x));
  let y = findMean(points.map((point) => point.y));
  while (countNear(taken, { x, y }, size * 2 + 4) > 0) y -= 6;
  return { x, y };
};

/** Another pull has its tag on the edge of its area, or none when there is no room at this zoom. */
const placeOnEdge = ({ points, isPointed }: TagWish, taken: readonly ScreenPoint[], space: TagSpace): ScreenPoint | null => {
  const measureCost = (spot: ScreenPoint): number => countNear(taken, spot, space.size * 2 + 1) * TAG_COST + countNear(space.crowd, spot, MOB_RADIUS);
  const best = findCheapest(listEdges(points, space), measureCost);
  return best && (best.cost < TAG_COST || isPointed) ? best.entry : null;
};

/** Places the tags one after the other: the one that the player points at, the bosses, and then the others in order. */
const placeTags = (wishes: readonly TagWish[], space: TagSpace): readonly PlacedTag[] => {
  const ordered = wishes.toSorted((first, second) =>
    Number(second.isPointed) - Number(first.isPointed) || Number(second.isBoss) - Number(first.isBoss) || first.pull - second.pull);
  const tags: PlacedTag[] = [];
  for (const wish of ordered) {
    const spot = wish.isBoss ? placeOnBoss(wish.points, tags, space.size) : placeOnEdge(wish, tags, space);
    if (spot) tags.push({ ...spot, pull: wish.pull, isBoss: wish.isBoss });
  }
  return tags;
};

/** The four sides of a tag where its name can go. */
const listNameSpots = ({ text, width, x, y }: NameWish): readonly NameSpot[] => {
  const createSpot = (align: PlacedName['align'], textX: number, textY: number, left: number): NameSpot =>
    ({ text, align, x: textX, y: textY, left, right: left + width + 2, top: textY - HALF_LINE, bottom: textY + HALF_LINE });
  return [
    createSpot('left', x + 17, y, x + 16),
    createSpot('right', x - 17, y, x - 18 - width),
    createSpot('center', x, y - 23, x - width / 2 - 1),
    createSpot('center', x, y + 23, x - width / 2 - 1),
  ];
};

const overlaps = (first: NameSpot, second: NameSpot): boolean =>
  first.left < second.right && first.right > second.left && first.top < second.bottom && first.bottom > second.top;

const covers = ({ left, right, top, bottom }: NameSpot, { x, y }: ScreenPoint): boolean =>
  x + HALF_LINE > left && x - HALF_LINE < right && y + HALF_LINE > top && y - HALF_LINE < bottom;

/** Places each name beside its tag where it is clear of the other names, and covers the fewest tags. */
const placeNames = (wishes: readonly NameWish[], tags: readonly ScreenPoint[], { width }: Viewport): readonly PlacedName[] => {
  const named: NameSpot[] = [];
  return wishes.flatMap((wish): PlacedName[] => {
    const free = listNameSpots(wish).filter((spot) => spot.left >= 2 && spot.right <= width - 2 && !named.some((other) => overlaps(other, spot)));
    const best = findCheapest(free, (spot) => tags.filter((tag) => covers(spot, tag)).length + BOSS_COST * wishes.filter((other) => covers(spot, other)).length);
    if (!best) return wish.isPointed ? [{ text: wish.text, align: 'left', x: wish.x + 17, y: wish.y }] : [];
    named.push(best.entry);
    return [best.entry];
  });
};

export { placeNames, placeTags };
export type { NameWish, PlacedName, PlacedTag, TagSpace, TagWish };
