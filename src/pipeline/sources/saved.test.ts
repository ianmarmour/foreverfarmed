import { describe, expect, it } from 'vitest';
import { compareBuilds } from './build.ts';
import { readClassicWorld } from './classic.ts';
import { readWowheadRecords } from './wowhead.ts';

describe('compareBuilds', () => {
  it('orders versions by their numbers', () => {
    expect(['1.60.1.71619', '1.9.0.1', '1.60.1.9999'].toSorted(compareBuilds)).toEqual(['1.9.0.1', '1.60.1.9999', '1.60.1.71619']);
  });
});

describe('readClassicWorld', () => {
  it('reads the saved file', () => {
    const { creatures, objects, objectSpawns, pools } = readClassicWorld();
    expect(objects.get(1618)).toMatchObject({ name: 'Peacebloom', uses: [1, 1] });
    expect(objectSpawns.get(1618)?.length).toBe(objects.get(1618)?.spawnCount);
    expect(creatures.get(1)).toMatchObject({ level: 1, mapId: null });
    expect(pools.size).toBeGreaterThan(1000);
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
