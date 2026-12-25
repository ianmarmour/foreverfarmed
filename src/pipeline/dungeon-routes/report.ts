// Tells the log what a route does, so that it can be checked against how groups really run the dungeon.
import { sumBy } from '../../domain/statistics.ts';
import type { MobCount } from '../../schema/dungeon.ts';
import type { DungeonMap } from '../../schema/dungeon-map.ts';
import type { PipelineContext } from '../step.ts';
import type { DungeonDescription } from './description.ts';
import type { MappedRoute } from './map/map-file.ts';
import type { DrawnImages } from './map/map-images.ts';

/** A route that was just worked out. */
interface FinishedRoute {
  readonly description: DungeonDescription;
  readonly mapped: MappedRoute;
  readonly map: DungeonMap;
  readonly images: DrawnImages;
  readonly seconds: number;
}

const reportRoute = ({ description, mapped, map, images, seconds }: FinishedRoute, findMobName: (mobId: number) => string, { log }: PipelineContext): void => {
  const { name, dungeon, shares } = description;
  const { skippedIds, unreachedIds } = mapped.route;
  const countTrash = (mobs: readonly MobCount[]): number => sumBy(mobs.filter(({ mobId }) => !dungeon.bossIds.includes(mobId)), ({ count }) => count);
  const recorded = countTrash([...shares.standing].map(([mobId, count]) => ({ mobId, count: count * shares.findShare(mobId) })));
  const listNames = (mobIds: Iterable<number>): string => [...mobIds].map(findMobName).join(', ');
  log(`${name}: ${map.pulls.length} pulls and ${map.skipped.length} packs left alone, ${map.run.walkYards} yards, in ${seconds.toFixed(0)} s`);
  log(`   ${Math.round(countTrash(map.run.mobs))} of ${Math.round(countTrash(dungeon.mobs))} other mobs, where groups are recorded to kill ${Math.round(recorded)}`);
  log(`   ${images.squareCount} square yards of floor, ${images.pieceCount} pictures`);
  log(`   ${map.pulls.flatMap(({ bossId }) => (bossId === null ? [] : [findMobName(bossId)])).join(' > ')}`);
  if (map.quests.length > 0) log(`   quests: ${map.quests.map(({ target }) => target).join(', ')}`);
  if (skippedIds.length > 0) log(`   too far away: ${listNames(skippedIds)}`);
  if (unreachedIds.length > 0) log(`   CAN'T BE REACHED: ${listNames(new Set(unreachedIds))}`);
  if (map.unplaced.length > 0) log(`   nowhere on the map: ${map.unplaced.map(({ mobId, count }) => `${findMobName(mobId)} ${count}`).join(', ')}`);
};

export { reportRoute };
