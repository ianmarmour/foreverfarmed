// Lists every way to get each item: mobs, skins, plants, veins, and fishing.
import { isUsuallyAway } from '../../../domain/farm.ts';
import type { GatherSource, ItemSource, MobSource } from '../../../schema/item.ts';
import type { Drop, Mob } from '../../../schema/mob.ts';
import { type GatheringLock, readGatheringLocks } from '../../gathering-lock.ts';
import { NEW_NODES } from '../../new-nodes.ts';
import { roundDigits } from '../../round.ts';
import type { ClassicObject, ClassicWorld } from '../../sources/classic.ts';
import type { QuestieItem, QuestieObject } from '../../sources/questie.ts';
import { type RecordedLoot, type RecordedObjects, findRecordedLoot } from '../../sources/wowhead.ts';
import type { Row } from '../../table.ts';
import { type Areas, findZone } from '../areas.ts';
import type { MobLoot } from '../pools/pools.ts';

/** One way to get an item. */
interface FoundSource {
  readonly itemId: number;
  readonly source: ItemSource;
  /** Whether its rate comes from a few corpses with nothing to compare it with. */
  readonly isRough: boolean;
}

/** What the plants, the veins, and the water are read from. */
interface GatherSources {
  readonly world: Pick<ClassicWorld, 'objects' | 'fishing'>;
  readonly objects: ReadonlyMap<number, QuestieObject>;
  readonly questieItems: ReadonlyMap<number, QuestieItem>;
  /** The client's table of locks. */
  readonly locks: readonly Row[];
  readonly recorded: RecordedObjects;
  readonly areas: Areas;
}

/** A plant, a vein, or a school of fish. */
interface GatherNode {
  readonly name: string;
  readonly place: string;
  readonly lock: GatheringLock | null;
  /** What it gave in the 1.12 game. */
  readonly classic: ClassicObject | undefined;
  /** What players got from it. */
  readonly loot: RecordedLoot | null;
}

/** Things in the water that players fish in. */
const FISHING_POOL = /school|floating|wreckage|oil spill|swarm|patch of elemental water|churning|debris/i;
/** Items in fewer than this share of the gathers are mistakes. */
const RAREST = 0.001;
const POOR_PLACES: ReadonlySet<Mob['placeKind']> = new Set(['raid', 'battleground', 'town']);

/** Whether a mob is a poor farm: a rare or a boss, one that is seldom there or that only some players can fight, or one in a raid or a town. */
const isPoorFarm = (mob: Mob): boolean =>
  (mob.rank !== 'normal' && mob.rank !== 'elite') || mob.isFactionNpc || isUsuallyAway(mob) || mob.isSkullLevel || POOR_PLACES.has(mob.placeKind);

const listMobSources = (mobs: readonly Mob[], loot: ReadonlyMap<number, MobLoot>): readonly FoundSource[] =>
  mobs.flatMap((mob) => {
    const isPoor = isPoorFarm(mob);
    const createSource = (kind: MobSource['kind'], { itemId, chance, units, isRough }: Drop): FoundSource => ({ itemId, source: { kind, mobId: mob.id, chance, units, isPoorFarm: isPoor }, isRough });
    const { drops = [], skins = [] } = loot.get(mob.id) ?? {};
    return [...drops.filter(({ chance }) => chance > 0).map((drop) => createSource('loot', drop)), ...skins.map((skin) => createSource('skinning', skin))];
  });

const createGatherSource = (itemId: number, chance: number, units: number, node: Omit<GatherSource, 'chance' | 'units'>): FoundSource => ({
  itemId,
  source: { ...node, chance: roundDigits(chance * 100), units: roundDigits(units) },
  isRough: false,
});

/** The zone of an object, or how many zones there are when it stands in several. */
const nameZones = (object: QuestieObject | undefined, areas: Areas): string => {
  const names = new Set([...(object?.spawns.keys() ?? [])].flatMap((zoneId) => findZone(areas, zoneId)?.name || []));
  return names.size > 1 ? `${names.size} zones` : ([...names][0] ?? '');
};

/** Every object that can hold an item, with the items that any source has for it. */
const listHolders = ({ world, questieItems, recorded, objects }: GatherSources, locks: ReadonlyMap<number, GatheringLock>): ReadonlyMap<string, readonly [objectId: number, itemId: number]> => {
  const known = [...world.objects].flatMap(([objectId, { loot }]) => [...loot.keys()].map((itemId) => [objectId, itemId] as const));
  const named = [...questieItems].flatMap(([itemId, { objectIds }]) => objectIds.map((objectId) => [objectId, itemId] as const));
  const gathered = [...world.objects].flatMap(([objectId, object]) => {
    const loot = locks.get(object.lockId)?.skill ? findRecordedLoot(recorded, objectId, objects.get(objectId)?.name || object.name) : null;
    return [...(loot?.drops ?? [])].filter(([, { seen }]) => loot !== null && seen / loot.total >= RAREST).map(([itemId]) => [objectId, itemId] as const);
  });
  return new Map([...known, ...named, ...gathered].map((pair) => [pair.join(':'), pair]));
};

/** How often a node gives an item, from 0 to 1, and how many a gather gives on average. */
const findGatherRate = ({ lock, classic, loot }: GatherNode, itemId: number): readonly [chance: number, units: number] => {
  const seen = loot?.drops.get(itemId);
  if (loot && seen) return [seen.seen / loot.total, (seen.seen / loot.total) * (seen.average ?? 1)];
  // A vein that players recorded doesn't give the other things that the 1.12 game had in it.
  const old = loot && lock?.profession === 'mining' ? null : classic?.loot.get(itemId);
  return old ? [old.chance, old.count] : [0, 0];
};

const listNodeSources = (sources: GatherSources): readonly FoundSource[] => {
  const { world, objects, locks, recorded, areas } = sources;
  const lockById = readGatheringLocks(locks);
  const holders = listHolders(sources, lockById);
  const nodes = new Map(
    [...new Set([...holders.values()].map(([objectId]) => objectId))].map((objectId): [number, GatherNode] => {
      const classic = world.objects.get(objectId);
      const lock = lockById.get(classic?.lockId ?? 0) ?? null;
      const name = objects.get(objectId)?.name || (classic?.name ?? '');
      return [objectId, { name, place: nameZones(objects.get(objectId), areas), lock, classic, loot: lock?.skill ? findRecordedLoot(recorded, objectId, name) : null }];
    }),
  );
  return [...holders.values()].flatMap(([objectId, itemId]) => {
    const node = nodes.get(objectId);
    const kind = node?.lock?.profession ?? (node && FISHING_POOL.test(node.name) ? 'fishing' : null);
    if (!node?.name || !kind) return [];
    const [chance, units] = findGatherRate(node, itemId);
    return chance > 0 ? [createGatherSource(itemId, chance, units, { kind, name: node.name, place: node.place, skill: node.lock?.skill ?? 0 })] : [];
  });
};

const listNewNodeSources = (recorded: RecordedObjects): readonly FoundSource[] =>
  NEW_NODES.flatMap(({ objectId, name, profession, skill }) => {
    const { total = 1, drops = new Map() } = recorded.get(objectId)?.loot ?? {};
    return [...drops]
      .filter(([, { seen }]) => seen / total >= RAREST)
      .map(([itemId, { seen, average }]) => createGatherSource(itemId, seen / total, (seen / total) * (average ?? 1), { kind: profession, name, place: 'Mount Hyjal', skill }));
  });

/** What open water gives in each zone in the 1.12 game. Nobody records fishing in WoW Forever yet. */
const listFishingSources = ({ world, areas }: Pick<GatherSources, 'world' | 'areas'>): readonly FoundSource[] =>
  [...world.fishing].flatMap(([zoneId, loot]) => {
    const place = areas.get(zoneId)?.name;
    if (!place) return [];
    return [...loot].filter(([, { chance }]) => chance > 0).map(([itemId, { chance, count }]) => createGatherSource(itemId, chance, count, { kind: 'fishing', name: '', place, skill: 0 }));
  });

const listGatherSources = (sources: GatherSources): readonly FoundSource[] => [...listNodeSources(sources), ...listNewNodeSources(sources.recorded), ...listFishingSources(sources)];

export { listGatherSources, listMobSources };
export type { FoundSource, GatherSources };
