// The lines of the list beside a dungeon's map: its pulls in order, or every mob of a full clear.
import type { DungeonContext, DungeonFarm, KillShare } from '../../../domain/dungeon.ts';
import { sumBy } from '../../../domain/statistics.ts';
import { formatChance, formatCount } from '../../text/numbers.ts';
import { type Route, type RoutePull, type RouteStop, createKillFinder } from './route.ts';

/** One line of the list. */
type RouteEntry =
  | { readonly kind: 'pull'; readonly index: number; readonly pull: RoutePull }
  | { readonly kind: 'stop'; readonly stop: RouteStop }
  | ({ readonly kind: 'mob'; readonly mobId: number; /** The name of a boss. */ readonly title: string | null; readonly text: string } & KillShare)
  | ({ readonly kind: 'rest'; readonly text: string } & KillShare);

/** A boss that is in fewer runs than this isn't in every one. */
const EVERY_RUN = 0.95;
/** From this many on, the number in a run is told. */
const SEVERAL = 1.5;

const describeCount = (name: string, count: number): string => (count >= SEVERAL ? `${formatCount(count)} ${name}` : name);

/** Every mob of a dungeon with what all of its kills take and earn: the bosses, and then the others, each the best first. */
const listMobEntries = (farm: DungeonFarm, context: DungeonContext, findName: (mobId: number) => string) => {
  const findKill = createKillFinder(farm, context);
  const bossIds = new Set(farm.dungeon.bossIds);
  return farm.mobs
    .map(({ mobId, count }) => {
      const { seconds, copper } = findKill(mobId);
      const name = findName(mobId);
      const isBoss = bossIds.has(mobId);
      const bossText = count < EVERY_RUN ? `${formatChance(count * 100)} of runs` : '';
      const texts = isBoss ? { title: name, text: bossText } : { title: null, text: describeCount(name, count) };
      return { kind: 'mob', mobId, isBoss, seconds: seconds * count, copper: copper * count, ...texts } as const;
    })
    .toSorted((first, second) => Number(second.isBoss) - Number(first.isBoss) || second.copper - first.copper);
};

/** The pulls in order, with the quests between them. */
const listPullEntries = ({ pulls, stops }: Route): readonly RouteEntry[] =>
  [
    ...stops.map((stop) => ({ at: stop.at - 0.5, entry: { kind: 'stop', stop } as const })),
    ...pulls.map((pull, index) => ({ at: pull.at, entry: { kind: 'pull', index, pull } as const })),
  ].toSorted((first, second) => first.at - second.at).map(({ entry }) => entry);

/** The list of a run. What its lines leave of the run's gold and time is in the last one. */
const listEntries = (route: Route, farm: DungeonFarm, context: DungeonContext, findName: (mobId: number) => string): readonly RouteEntry[] => {
  const { isFullClear, hasUnplacedMobs, pulls } = route;
  const mobs = isFullClear ? listMobEntries(farm, context, findName) : [];
  const listed: readonly KillShare[] = isFullClear ? mobs : pulls;
  const rest = {
    copper: farm.copperPerRun - sumBy(listed, ({ copper }) => copper),
    seconds: isFullClear ? farm.time.opening : farm.secondsPerRun - farm.time.walking - sumBy(listed, ({ seconds }) => seconds),
  };
  const text = isFullClear || !hasUnplacedMobs ? 'Chests and crates' : 'Chests, crates and mobs with no known spot';
  return [...(isFullClear ? mobs : listPullEntries(route)), ...(rest.copper >= 1 ? [{ kind: 'rest', text, ...rest } as const] : [])];
};

export { listEntries };
export type { RouteEntry };
