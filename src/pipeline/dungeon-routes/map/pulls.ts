// Groups the packs of a route into pulls, and cuts its way into parts that a map from above can show.
import type { Place } from '../../dungeons/places/spawn-file.ts';
import { sumBy } from '../../../domain/statistics.ts';
import { measureWalked } from '../route/bundle.ts';
import type { Route, RoutePack } from '../route/route.ts';

/** Packs that a group pulls together. */
interface Pull {
  /** Where on the way it is, as an index in `way`. */
  readonly at: number;
  readonly bossId: number | null;
  readonly packs: readonly RoutePack[];
}

/** A pack that the group pulls. */
interface PulledPack extends RoutePack {
  readonly at: number;
}

/** The most mobs of a pull. */
const MOST_MOBS = 8;
/** Yards of the way between the packs of a pull, and yards between their mobs. */
const PULL_WALK = 16;
const PULL_YARDS = 24;
/** A boss that is there less often than this doesn't make a boss's pull. */
const LEAST_BOSS = 0.5;

/** A way goes over itself where it comes within these yards of where it was, and this many yards higher or lower. */
const OVER_YARDS = 14;
const STOREY_YARDS = 9;
/** Yards of the way over itself after which a new part starts. */
const CROSSING_YARDS = 30;
/** A part with fewer pulls than this, such as a flight of stairs, belongs to the one before. */
const LEAST_PULLS = 3;

/** The yards between the closest mobs of two packs, where a yard of height counts twice. */
const measurePackGap = (first: RoutePack, second: RoutePack): number =>
  Math.min(...first.mobs.flatMap(({ place }) => second.mobs.map((mob) => Math.hypot(place.x - mob.place.x, place.y - mob.place.y, (place.z - mob.place.z) * 2))));

/** Finds the boss of a pack that is there in most runs, or null. */
const findUsualBoss = ({ bossId, mobs }: RoutePack): number | null => (mobs.some(({ mobId, count }) => mobId === bossId && count >= LEAST_BOSS) ? bossId : null);

const listPulledPacks = (packs: readonly RoutePack[]): readonly PulledPack[] =>
  packs
    .flatMap((pack) => (pack.at === null ? [] : [{ ...pack, at: pack.at }]))
    .toSorted((first, second) => first.at - second.at || Number(first.bossId !== null) - Number(second.bossId !== null));

/** Groups packs that are met soon after each other and stand close to each other. Gives the pulls in order. */
const groupPulls = ({ line, packs }: Pick<Route, 'line' | 'packs'>): readonly Pull[] => {
  const walked = measureWalked(line);
  const canJoin = (pull: Pull, pack: PulledPack): boolean =>
    !pack.isScripted &&
    (walked[pack.at] ?? 0) - (walked[pull.at] ?? 0) <= PULL_WALK &&
    pull.packs.some((other) => !other.isScripted && measurePackGap(pack, other) <= PULL_YARDS) &&
    sumBy(pull.packs, ({ count }) => count) + pack.count <= MOST_MOBS &&
    !(findUsualBoss(pack) !== null && pull.bossId !== null);
  const pulls: Pull[] = [];
  for (const pack of listPulledPacks(packs)) {
    const last = pulls.at(-1);
    if (last && canJoin(last, pack)) pulls[pulls.length - 1] = { ...last, bossId: last.bossId ?? findUsualBoss(pack), packs: [...last.packs, pack] };
    else pulls.push({ at: pack.at, bossId: findUsualBoss(pack), packs: [pack] });
  }
  return pulls;
};

/** Remembers the places of a way, and tells whether another place is above or below them. */
const createStoreys = (): { readonly add: (place: Place) => void; readonly isOver: (place: Place) => boolean } => {
  const byArea = new Map<string, Place[]>();
  const sides = [-1, 0, 1];
  const findArea = (value: number): number => Math.floor(value / OVER_YARDS);
  const isAbove = (place: Place, other: Place): boolean => Math.hypot(place.x - other.x, place.y - other.y) < OVER_YARDS && Math.abs(place.z - other.z) > STOREY_YARDS;
  return {
    add: (place) => {
      const key = `${findArea(place.x)},${findArea(place.y)}`;
      const places = byArea.get(key);
      if (places) places.push(place);
      else byArea.set(key, [place]);
    },
    isOver: (place) => sides.some((row) => sides.some((column) => byArea.get(`${findArea(place.x) + row},${findArea(place.y) + column}`)?.some((other) => isAbove(place, other)))),
  };
};

/** Finds the places where a way has gone on above or below itself for a while. Each one starts a part. */
const findCrossings = (line: readonly Place[]): readonly number[] => {
  const starts = [0];
  let storeys = createStoreys();
  let crossingAt: number | null = null;
  let yards = 0;
  for (let index = 0; index < line.length; index += 1) {
    const [place, previous] = [line[index], line[index - 1]];
    if (!place) break;
    if (!storeys.isOver(place)) crossingAt = null;
    else if (crossingAt === null) [crossingAt, yards] = [index, 0];
    else yards += previous ? Math.hypot(place.x - previous.x, place.y - previous.y) : 0;
    if (crossingAt === null || yards <= CROSSING_YARDS) {
      storeys.add(place);
      continue;
    }
    // The new part starts where the crossing did, so the places after that belong to it.
    starts.push(crossingAt);
    storeys = createStoreys();
    storeys.add(line[crossingAt] ?? place);
    [index, crossingAt, yards] = [crossingAt, null, 0];
  }
  return starts;
};

/** Finds where each part of a way starts, so that a map from above shows none of a part on top of itself. */
const findPartStarts = (line: readonly Place[], pulls: readonly Pull[]): readonly number[] => {
  const starts = [...findCrossings(line)];
  for (let part = starts.length - 1; part >= 0; part -= 1) {
    const [start, end] = [starts[part] ?? 0, starts[part + 1] ?? Infinity];
    if (starts.length > 1 && pulls.filter(({ at }) => at >= start && at < end).length < LEAST_PULLS) starts.splice(Math.max(part, 1), 1);
  }
  return starts;
};

export { findPartStarts, groupPulls };
export type { Pull };
