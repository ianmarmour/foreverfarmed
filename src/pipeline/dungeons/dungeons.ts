// Writes the dungeons, `dungeons.json`: each one's mobs with how many of each a run has, and what else can be looted there.
// It also writes how long runs take, `dungeon-times.json`, what Undermine Reals buy, `reals.json`, and where everything
// stands, `state/dungeons/spawns.json`. The mobs' own rows in `loot/mobs.json` get what the dungeons say about them.
import path from 'node:path';
import { findMedian, sumBy } from '../../domain/statistics.ts';
import { type Dungeon, dungeonsSchema, realExchangeSchema, recordedTimesSchema } from '../../schema/dungeon.ts';
import { nodeCatalogSchema } from '../../schema/gathering.ts';
import { itemsSchema } from '../../schema/item.ts';
import { type Mob, mobsSchema } from '../../schema/mob.ts';
import { readData, writeData } from '../files.ts';
import { readGatheringLocks } from '../gathering-lock.ts';
import { roundTo } from '../round.ts';
import { type ClassicWorld, readClassicWorld } from '../sources/classic.ts';
import { findClientTables, readClientTable } from '../sources/client-tables.ts';
import { countRecordedKills, readDropTables } from '../sources/drop-tables.ts';
import { type DungeonGuide, parseDungeonGuide, readDungeonText, readRealGuide } from '../sources/dungeon-guide.ts';
import { readQuestieNpcs } from '../sources/questie.ts';
import { type WowheadRecord, readWowheadRecords } from '../sources/wowhead.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { type BossSources, type SettledMobs, measureCorpseFactor, settleBosses } from './bosses.ts';
import { type DungeonDraft, draftDungeon, draftWings } from './draft.ts';
import { listGuidedSpawns } from './places/guided-places.ts';
import { createHealthTable } from './health.ts';
import { type Counts, isWellRecorded } from './kill-records.ts';
import { measureLevels } from './levels.ts';
import { updateMobs } from './mob-facts.ts';
import { type TrashFactors, createNewDungeon } from './new-dungeon.ts';
import { type DungeonObjects, type ObjectSources, listObjects } from './objects.ts';
import { measurePacks } from './places/packs.ts';
import { listPinnedSpawns } from './places/pinned-places.ts';
import { createExchange } from './reals.ts';
import { updateRunTimes } from './run-times.ts';
import { type RunSpawns, dungeonSpawnsSchema } from './places/spawn-file.ts';
import { WINGED_DUNGEONS, fileMobs } from './winged.ts';

/** The raids that WoW Forever added. */
const NEW_RAIDS = ['Hyjal Summit', 'Barrow Deeps'];

/** A dungeon of the 1.12 game with its mobs and objects worked out. */
interface KnownDungeon {
  readonly draft: DungeonDraft;
  readonly settled: SettledMobs;
  readonly objects: DungeonObjects;
}

/** The mobs inside each dungeon, by its name. Some are listed for a dungeon and all stand outside its portal, or only come for an event. */
const groupByDungeon = (mobs: readonly Mob[], { creatures, instanceSpawns }: ClassicWorld): ReadonlyMap<string, readonly Mob[]> => {
  const isOutside = (mobId: number): boolean => (creatures.get(mobId)?.spawnCount ?? 0) > 0 && !instanceSpawns.has(mobId);
  return Map.groupBy(mobs.filter(({ id, placeKind, isEventOnly }) => placeKind === 'dungeon' && !isEventOnly && !isOutside(id)), ({ place }) => place);
};

/** One draft for each run of a dungeon: its wings, or the whole dungeon. */
const draftRuns = (place: string, mobs: readonly Mob[], world: ClassicWorld, context: PipelineContext): readonly DungeonDraft[] => {
  const winged = WINGED_DUNGEONS.get(place);
  const filing = winged ? fileMobs(readDungeonText(place, context), winged.wings) : null;
  const wings = winged && filing ? draftWings(place, winged, filing, mobs, world) : [];
  return wings.length > 0 ? wings : [draftDungeon(place, mobs, world)];
};

const settleDraft = (draft: DungeonDraft, guide: DungeonGuide, bossSources: BossSources, objectSources: ObjectSources): KnownDungeon => {
  const counts = draft.mobs.map(({ mob, count }) => ({ mobId: mob.id, count }));
  return { draft, settled: settleBosses(counts, new Set(guide.bossIds), bossSources), objects: listObjects(draft.objects, objectSources) };
};

const createDungeon = ({ draft, settled, objects }: KnownDungeon): Dungeon => {
  const packs = measurePacks(draft.mobSpawns);
  return {
    levels: measureLevels(draft.mobs),
    mobs: settled.mobs,
    bossIds: settled.bossIds,
    objects: objects.objects,
    packCount: packs?.packCount ?? null,
    walkYards: packs?.walkYards ?? null,
    groupSize: draft.groupSize,
    realBossIds: [],
    isCountedFromKills: false,
  };
};

const createRunSpawns = ({ draft: { place, mapId, mobSpawns }, objects }: KnownDungeon, calmIds: ReadonlySet<number>): RunSpawns => ({
  mapId,
  place,
  calmIds: [...new Set(mobSpawns.map(({ mobId }) => mobId))].filter((mobId) => calmIds.has(mobId)),
  mobs: mobSpawns,
  objects: objects.spawns,
});

/** How many times less fully the two databases record the other mobs than the bosses, in a typical dungeon of the 1.12 game. */
const measureFactors = (known: readonly KnownDungeon[], sources: BossSources, { log }: PipelineContext): TrashFactors => {
  const kills = findMedian(known.flatMap(({ settled }) => settled.killFactor ?? [])) ?? 0;
  const corpses = findMedian(known.flatMap(({ settled }) => measureCorpseFactor(settled, sources) ?? [])) ?? 0;
  log(`Forever Drop Tables records trash ${roundTo(kills, 1)} times less fully than bosses, and Wowhead ${roundTo(corpses, 1)} times`);
  return { kills, corpses };
};

const countStanding = ({ instanceSpawns }: ClassicWorld): Counts => new Map([...instanceSpawns].map(([mobId, spawns]) => [mobId, sumBy(spawns, ({ count }) => count)]));

/** Everything that the dungeons are worked out from. */
interface DungeonSources {
  readonly world: ClassicWorld;
  readonly mobs: readonly Mob[];
  /** What Wowhead recorded about each mob, and about what Reals buy. */
  readonly npcs: ReadonlyMap<number, WowheadRecord>;
  readonly crates: ReadonlyMap<number, WowheadRecord>;
  readonly bossSources: BossSources;
  readonly objectSources: ObjectSources;
  readonly readGuide: (place: string) => DungeonGuide;
}

const readSources = async (context: PipelineContext): Promise<DungeonSources> => {
  const world = readClassicWorld();
  const { npcs, items: crates } = readWowheadRecords();
  const mobs = readData(path.join(context.dataFolder, 'loot/mobs.json'), mobsSchema);
  const locks = readGatheringLocks(readClientTable(findClientTables(context), 'Lock'));
  const { types: nodeTypes } = readData(path.join(context.dataFolder, 'nodes.json'), nodeCatalogSchema);
  const corpses = new Map([...npcs].map(([mobId, { loot }]) => [mobId, loot?.total ?? 0]));
  const calmIds = new Set([...(await readQuestieNpcs(context))].filter(([, { friendlyTo }]) => friendlyTo).map(([mobId]) => mobId));
  const bossSources: BossSources = { mobs: new Map(mobs.map((mob) => [mob.id, mob])), records: { kills: countRecordedKills(await readDropTables(context)), corpses }, standing: countStanding(world), calmIds };
  const objectSources: ObjectSources = { world, locks, nodeTypes };
  const readGuide = (place: string): DungeonGuide =>
    parseDungeonGuide(readDungeonText(place, context), (mobId) => (isWellRecorded(corpses, mobId) ? new Set(npcs.get(mobId)?.loot?.drops.keys()) : null));
  return { world, npcs, crates, mobs, bossSources, objectSources, readGuide };
};

const writeDungeons = async (context: PipelineContext): Promise<void> => {
  const { dataFolder, stateFolder, log } = context;
  const { world, npcs, crates, mobs, bossSources, objectSources, readGuide } = await readSources(context);
  const places = [...groupByDungeon(mobs, world)];
  const isNew = (inside: readonly Mob[]): boolean => !inside.some(({ id }) => world.creatures.has(id));
  const known = places
    .filter(([, inside]) => !isNew(inside))
    .flatMap(([place, inside]) => draftRuns(place, inside, world, context))
    .map((draft) => settleDraft(draft, readGuide(draft.place), bossSources, objectSources));
  const factors = measureFactors(known, bossSources, context);
  const newSources = { records: bossSources.records, factors, recordedNpcs: npcs, items: readData(path.join(dataFolder, 'loot/items.json'), itemsSchema) };
  const newDungeons = places.filter(([, inside]) => isNew(inside)).map(([place, inside]) => createNewDungeon(place, inside, readGuide(place), newSources));

  const reals = readRealGuide(context);
  const all = [...known.map((dungeon) => [dungeon.draft.name, createDungeon(dungeon)] as const), ...newDungeons.map(({ name, dungeon }) => [name, dungeon] as const)];
  const dungeons = Object.fromEntries(
    all.map(([name, dungeon]) => [name, { ...dungeon, realBossIds: dungeon.mobs.map(({ mobId }) => mobId).filter((mobId) => reals.bossIds.has(mobId)) }]),
  );
  const knownSpawns = known.filter(({ draft }) => draft.mobSpawns.length > 0).map((dungeon) => [dungeon.draft.name, createRunSpawns(dungeon, bossSources.calmIds)] as const);
  const runs = Object.fromEntries([...knownSpawns, ...listPinnedSpawns(dungeons, npcs), ...listGuidedSpawns(dungeons)]);
  const newRaids = NEW_RAIDS.map((name) => ({ name, bossIds: readGuide(name).bossIds }));
  const findHealth = createHealthTable(mobs, world, bossSources.standing);
  const exchange = createExchange(reals, crates);

  writeData(path.join(dataFolder, 'dungeons.json'), dungeonsSchema, dungeons);
  writeData(path.join(dataFolder, 'dungeon-times.json'), recordedTimesSchema, [...(await updateRunTimes(new Set(Object.keys(dungeons)), context))]);
  if (exchange) writeData(path.join(dataFolder, 'reals.json'), realExchangeSchema, { ...exchange, items: [...exchange.items] });
  writeData(path.join(stateFolder, 'dungeons/spawns.json'), dungeonSpawnsSchema, { trashFactor: factors.corpses, runs });
  writeData(path.join(dataFolder, 'loot/mobs.json'), mobsSchema, [...updateMobs(mobs, { dungeons: Object.values(dungeons), newDungeons, newRaids, recordedNpcs: npcs, findHealth })]);
  log(`${Object.keys(dungeons).length} dungeons with ${sumBy(Object.values(dungeons), ({ objects }) => objects.length)} kinds of lootable object, and ${reals.bossIds.size} bosses that give Reals`);
};

const dungeonsStep: PipelineStep = { name: 'dungeons', run: writeDungeons };

export { dungeonsStep };
