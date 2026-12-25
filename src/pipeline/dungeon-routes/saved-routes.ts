// Remembers what each dungeon's route was worked out from, because that takes minutes and little of it ever changes.
import crypto from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import { readOptionalData, writeData } from '../files.ts';
import { roundTo } from '../round.ts';
import type { PipelineContext } from '../step.ts';
import type { DungeonDescription } from './description.ts';
import type { MobSpawn, Place } from '../dungeons/places/spawn-file.ts';
import { BOSS_ORDER, DOOR_YARDS } from './known-places.ts';
import { type RoutePlan, isBoss } from './plan.ts';

/** What a route was worked out from. */
interface SavedRoute {
  /** The version of the game client. */
  readonly build: string;
  /** A hash of the dungeon's description. */
  readonly key: string;
  /** What was read from the client, with a hash of each. */
  readonly inputs: readonly string[];
}

/** Bump this when the rules change, to work every route out again. */
const ROUTE_RULES = 24;

const savedRouteSchema = z.strictObject({ build: z.string(), key: z.string(), inputs: z.array(z.string()).readonly() });
/** `state/dungeons/done.json`. */
const savedRoutesSchema = z.strictObject({ build: z.string(), runs: z.record(z.string(), savedRouteSchema) });

const findFile = ({ stateFolder }: PipelineContext): string => path.join(stateFolder, 'dungeons/done.json');

const readSavedRoutes = (context: PipelineContext): Readonly<Record<string, SavedRoute>> => readOptionalData(findFile(context), savedRoutesSchema)?.runs ?? {};

/** Saves one route. It reads the file again first, because several processes can work on routes at once. */
const saveRoute = (name: string, route: SavedRoute, context: PipelineContext): void =>
  writeData(findFile(context), savedRoutesSchema, { build: route.build, runs: { ...readSavedRoutes(context), [name]: route } });

const listPoint = ({ x, y, z: height }: Place): readonly number[] => [x, y, height];

/** Lists each kind of mob, with everything that a route depends on. */
const listMobFacts = (plan: RoutePlan): readonly unknown[] =>
  [...plan.mobs].map(([mobId, { level, health, isCalm, isWeak, role, afterId, usualKills }]) => [
    mobId,
    { level, hp: health, calm: isCalm, weak: isWeak },
    isBoss(plan, mobId),
    role === 'goal',
    afterId ?? 0,
    roundTo(usualKills, 1),
    ...(BOSS_ORDER.has(mobId) ? [BOSS_ORDER.get(mobId)] : []),
  ]);

/**
 * Creates the key of a route. It is the same as long as nothing changes that the route depends on. Every route is worked out
 * again when the names or the order of the facts change here.
 */
const createRouteKey = ({ mapId, dungeon, plan, questPlaces, unplaced, objects }: DungeonDescription): string => {
  const listSpawn = (spawn: MobSpawn): unknown => ({ id: spawn.mobId, at: listPoint(spawn), n: spawn.count, ...(spawn.roams === null ? {} : { roams: spawn.roams }) });
  const doors = plan.closedDoors.map(({ place, yards }) => [...listPoint(place), ...(yards === DOOR_YARDS ? [] : [yards])]);
  const jumps = plan.jumps.map(({ from, to }) => [listPoint(from), listPoint(to)]);
  const facts = [
    mapId,
    listPoint(plan.door),
    ...(doors.length > 0 ? [doors] : []),
    ...(jumps.length > 0 ? [jumps] : []),
    plan.spawns.map(listSpawn),
    plan.scripted.map(listSpawn),
    unplaced.map(({ mobId, count }) => ({ id: mobId, at: [0, 0, 0], n: count })),
    questPlaces.map(({ target, quests, places }) => ({ target, quests, at: places.map(listPoint) })),
    plan.gates.map(({ bossId, needed, spawns }) => ({ before: bossId, need: needed, spawns: spawns.map(listSpawn) })),
    [dungeon.levels.low, dungeon.levels.high],
    listMobFacts(plan),
    objects.map((spawn) => [spawn.objectId, ...listPoint(spawn), spawn.count]),
    dungeon.objects.map(({ objectId }) => objectId),
  ];
  return crypto.createHash('sha1').update(JSON.stringify([ROUTE_RULES, facts])).digest('hex').slice(0, 16);
};

export { createRouteKey, readSavedRoutes, saveRoute };
export type { SavedRoute };
