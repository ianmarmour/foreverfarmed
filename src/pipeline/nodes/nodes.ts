// Writes where plants and veins grow, `nodes.json`, and which mobs are around: `fights.json` for the page, and
// `state/terrain/hostile.json` for the paths step.
import fs from 'node:fs';
import path from 'node:path';
import { sumBy } from '../../domain/statistics.ts';
import { zoneMapsSchema } from '../../schema/catalog.ts';
import { nodeCatalogSchema } from '../../schema/gathering.ts';
import { pullTableSchema } from '../../schema/pull.ts';
import { readData, writeData } from '../files.ts';
import { readClassicWorld } from '../sources/classic.ts';
import { readClientTable, updateClientTables } from '../sources/client-tables.ts';
import { readGathers } from '../sources/eg-link.ts';
import { readGatherMate } from '../sources/gathermate.ts';
import { readNorgannonNpcs } from '../sources/norgannon.ts';
import { readQuestieNpcs, readQuestieObjects } from '../sources/questie.ts';
import { readWowheadRecords } from '../sources/wowhead.ts';
import type { PipelineContext, PipelineStep } from '../step.ts';
import { parseTable } from '../table.ts';
import { attackersSchema, listAttackers } from './attackers.ts';
import { createNodeCatalog } from './catalog.ts';
import { createAttackCheck, listMobSpawns, listOpenWorldMobs } from './mobs.ts';
import { createPullTable } from './pulls.ts';
import { listNodeTypes } from './types.ts';
import { type ZoneArea, listZoneAreas } from './zone-maps.ts';

/** The first version of the game in which every plant gives twice the herbs. */
const HERB_CHANGE_BUILD = '1.60.1.71542';

const readZoneAreas = ({ dataFolder, stateFolder }: PipelineContext): ReadonlyMap<number, ZoneArea> =>
  listZoneAreas(readData(path.join(dataFolder, 'maps.json'), zoneMapsSchema), parseTable(fs.readFileSync(path.join(stateFolder, 'maps/UiMapAssignment.csv'), 'utf8')));

const writeNodes = async (context: PipelineContext): Promise<void> => {
  const areas = readZoneAreas(context);
  const tables = await updateClientTables(context);
  const objects = await readQuestieObjects(context);
  const world = readClassicWorld();
  const { objects: recorded } = readWowheadRecords();
  const types = listNodeTypes({ world, locks: readClientTable(tables, 'Lock'), objects, recorded, gathers: await readGathers(HERB_CHANGE_BUILD, context) });
  const catalog = createNodeCatalog({ types, areas, world, objects, gatherMate: await readGatherMate(context), recorded });

  const mobSources = { questie: await readQuestieNpcs(context), norgannon: await readNorgannonNpcs(context), creatures: world.creatures };
  const mobs = listOpenWorldMobs(mobSources);
  const isAttacking = createAttackCheck({ factions: readClientTable(tables, 'FactionTemplate'), areas: readClientTable(tables, 'AreaTable') });
  const scales = new Map([...areas].map(([zoneId, { scale }]) => [zoneId, scale]));
  const pulls = createPullTable({ mobs, spawns: listMobSpawns(mobSources), scales, isAttacking });

  writeData(path.join(context.stateFolder, 'terrain/hostile.json'), attackersSchema, listAttackers(mobs, catalog.zones.keys(), isAttacking));
  writeData(path.join(context.dataFolder, 'fights.json'), pullTableSchema, pulls);
  writeData(path.join(context.dataFolder, 'nodes.json'), nodeCatalogSchema, catalog);
  context.log(`${types.size} kinds of node at ${sumBy(catalog.zones.values(), ({ sites }) => sites.length)} sites in ${catalog.zones.size} zones`);
  context.log(`${pulls.pulls.size} mobs have others joining their fights`);
};

const nodesStep: PipelineStep = { name: 'nodes', run: writeNodes };

export { nodesStep };
