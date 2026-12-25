import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestPipeline } from '../testing/server.ts';
import { compareBuilds } from './build.ts';
import { readClassicWorld } from './classic.ts';
import { readWowheadPages, readWowheadRecords, writeWowheadPages } from './wowhead.ts';

const { stateFolder } = useTestPipeline();

beforeEach(() => fs.mkdirSync(stateFolder, { recursive: true }));

describe('compareBuilds', () => {
  it('orders versions by their numbers', () => {
    expect(['1.60.1.71619', '1.9.0.1', '1.60.1.9999'].toSorted(compareBuilds)).toEqual(['1.9.0.1', '1.60.1.9999', '1.60.1.71619']);
  });
});

describe('readClassicWorld', () => {
  it('reads the saved file', { timeout: 30_000 }, () => {
    const { items, creatures, objects, objectSpawns, pools, fishing, craftedItemIds, vendorItemIds } = readClassicWorld();
    expect(objects.get(1618)).toMatchObject({ name: 'Peacebloom', uses: [1, 1] });
    expect(objectSpawns.get(1618)?.length).toBe(objects.get(1618)?.spawnCount);
    expect(creatures.get(1)).toMatchObject({ level: 1, mapId: null });
    expect(pools.size).toBeGreaterThan(1000);
    expect(items.get(17)).toEqual({ name: 'Martin Fury', vendorPrice: 0, bindsOnPickup: false, classId: 4, subclassId: 4, quality: 6, stackSize: 1 });
    expect(fishing.get(1)?.get(6289)?.chance).toBe(0.4);
    expect([craftedItemIds.has(118), vendorItemIds.has(159)]).toEqual([true, true]);
  });
});

describe('writeWowheadPages', () => {
  it('writes the saved file as it is', { timeout: 30_000 }, () => {
    const file = path.join(stateFolder, 'wowhead.json');
    writeWowheadPages(readWowheadPages(), file);
    expect(fs.readFileSync(file).equals(fs.readFileSync(path.resolve(import.meta.dirname, '../../../source/wowhead.json')))).toBe(true);
  });
});

describe('readWowheadRecords', () => {
  it('reads the saved file by kind of page', () => {
    const { npcs, objects } = readWowheadRecords();
    expect(npcs.size).toBeGreaterThan(1000);
    expect(objects.get(566788)?.name).toBe('Marefoil');
    expect(objects.get(566788)?.pins.get('Mount Hyjal')?.length).toBeGreaterThan(10);
  });
});
