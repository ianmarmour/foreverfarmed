import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createItem } from '../../../tst/samples.ts';
import { zoneMapsSchema } from '../../schema/catalog.ts';
import { nodeCatalogSchema } from '../../schema/gathering.ts';
import { itemsSchema } from '../../schema/item.ts';
import { type LoopIndex, loopIndexSchema, loopPathsSchema } from '../../schema/loop.ts';
import { readData, writeData } from '../files.ts';
import { pathLinesSchema, zonePathsSchema } from '../paths/paths-file.ts';
import { useTestPipeline } from '../testing/server.ts';
import { loopsStep } from './loops.ts';
import { HERB, LOTUS, type SketchedSite, createFacts, createRing } from './samples.ts';

const context = useTestPipeline();
const [FELWOOD, HYJAL] = [361, 616];
const SITES: readonly SketchedSite[] = [...createRing(5, 9), [50, 50, LOTUS]];

const findDataFile = (name: string): string => path.join(context.dataFolder, name);
const readIndex = (): LoopIndex => readData(findDataFile('routes/index.json'), loopIndexSchema);

/** Saves two zones with the same sites, as the steps before this one do. */
const saveZones = (sites: readonly SketchedSite[], vendorPrice = 100): void => {
  const { zone, types, paths, lines } = createFacts(sites);
  writeData(findDataFile('nodes.json'), nodeCatalogSchema, { types, zones: new Map([[FELWOOD, zone], [HYJAL, zone]]) });
  writeData(findDataFile('maps.json'), zoneMapsSchema, new Map([[FELWOOD, { pictureId: 1, name: 'Felwood' }], [HYJAL, { pictureId: 2, name: 'Mount Hyjal' }]]));
  writeData(findDataFile('loot/items.json'), itemsSchema, new Map([[HERB, createItem({ vendorPrice })], [LOTUS, createItem({ vendorPrice })]]));
  for (const zoneId of [FELWOOD, HYJAL]) {
    writeData(findDataFile(`paths/${zoneId}.json`), zonePathsSchema, paths);
    writeData(findDataFile(`paths/${zoneId}.shapes.json`), pathLinesSchema, lines);
  }
};

const runStep = async (): Promise<string | undefined> => {
  context.messages.length = 0;
  await loopsStep.run(context);
  return context.messages.find((message) => message.includes('worked out'));
};

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000_000, toFake: ['Date'] });
  fs.mkdirSync(findDataFile('h'), { recursive: true });
  saveZones(SITES);
  return () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  };
});

describe('loopsStep', () => {
  it('writes the loops of every zone, and their lines', async () => {
    expect(await runStep()).toBe('2 zones worked out, 2 in all');
    const { zones, types, built, sight } = readIndex();
    expect([[...zones.keys()], [...types.keys()], built, sight]).toEqual([[FELWOOD, HYJAL], [HERB, LOTUS], 1_000_000, 100]);
    expect(readData(findDataFile('routes/361.json'), loopPathsSchema)).toHaveLength(zones.get(FELWOOD)?.loops.length ?? 0);
    expect(readData(findDataFile('routes/ore/index.json'), loopIndexSchema).zones.size).toBe(0);
  });

  it('finds loops again when a site changes, or after a week', async () => {
    await runStep();
    expect(await runStep()).toBe('0 zones worked out, 2 in all');
    vi.setSystemTime(1_000_000_000 + 8 * 24 * 60 * 60 * 1000);
    expect(await runStep()).toBe('2 zones worked out, 2 in all');
    saveZones(SITES.slice(1));
    expect(await runStep()).toBe('2 zones worked out, 2 in all');
    expect(readIndex().built).toBe(1_000_000 + 8 * 24 * 60 * 60);
  });

  it('can look at some zones only, and keeps the others', async () => {
    vi.stubEnv('ROUTES_ZONES', `${HYJAL}`);
    expect(await runStep()).toBe('1 zones worked out, 1 in all');
    vi.stubEnv('ROUTES_ZONES', `${FELWOOD}`);
    expect(await runStep()).toBe('1 zones worked out, 2 in all');
    vi.unstubAllEnvs();
    expect(await runStep()).toBe('0 zones worked out, 2 in all');
  });
});

describe('loopsStep when something is missing', () => {
  it('keeps the loops of a zone when the time is up', async () => {
    await runStep();
    saveZones(SITES.slice(1));
    vi.stubEnv('ROUTES_MINUTES', '-1');
    expect(await runStep()).toBe('0 zones worked out, 2 in all, 2 left for the next refresh');
    expect(await runStep()).toContain('2 left');
  });

  it('goes on when the paths of a zone cannot be read', async () => {
    fs.writeFileSync(findDataFile('paths/361.json'), '{}');
    expect(await runStep()).toBe('1 zones worked out, 1 in all');
    expect(context.messages.join('\n')).toContain('The loops of Felwood stay as they were');
  });

  it('leaves out a zone without a name or without paths', async () => {
    writeData(findDataFile('maps.json'), zoneMapsSchema, new Map([[FELWOOD, { pictureId: 1, name: 'Felwood' }]]));
    expect(await runStep()).toBe('1 zones worked out, 1 in all');
    fs.rmSync(findDataFile('paths/361.shapes.json'));
    expect(await runStep()).toBe('0 zones worked out, 0 in all');
  });
});
