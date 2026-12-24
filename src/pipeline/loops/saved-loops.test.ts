import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { NodeCatalog } from '../../schema/gathering.ts';
import { useTestPipeline } from '../testing/server.ts';
import { HERB, LOTUS, VEIN, createFacts, createNode } from './samples.ts';
import { createKeyMaker, readSavedLoops, saveLoops } from './saved-loops.ts';

const context = useTestPipeline();
const PATHS = path.join(context.dataFolder, 'paths.json');
const { zone, types } = createFacts([[10, 10, HERB, LOTUS], [20, 10, VEIN]]);
const catalog: NodeCatalog = { types, zones: new Map([[40, zone]]) };

const createKey = (changed: Partial<NodeCatalog> = {}, profession: 'herbalism' | 'mining' = 'herbalism'): string => createKeyMaker({ ...catalog, ...changed })(40, profession, PATHS);

beforeEach(() => {
  fs.mkdirSync(context.dataFolder, { recursive: true });
  fs.writeFileSync(PATHS, '{}');
});

describe('createKeyMaker', () => {
  it('changes the key with the nodes, the sites, and the paths', () => {
    const before = createKey();
    expect(before).toMatch(/^[0-9a-f]{16}$/);
    expect(createKey({ types: new Map([...types, [HERB, createNode(HERB, { respawnSeconds: 60 })]]) })).not.toBe(before);
    expect(createKey({ zones: new Map([[40, { ...zone, shareUp: new Map([[HERB, 0.1]]) }]]) })).not.toBe(before);
    fs.writeFileSync(PATHS, '{"falls":[]}');
    expect(createKey()).not.toBe(before);
  });

  it('keeps the key of the herbs when only an ore changes', () => {
    const changed = { types: new Map([...types, [VEIN, createNode(VEIN, { profession: 'mining', skill: 7 })]]) };
    expect(createKey(changed)).toBe(createKey());
    expect(createKey(changed, 'mining')).not.toBe(createKey({}, 'mining'));
  });
});

describe('saveLoops', () => {
  it('keeps the keys that another process saved', () => {
    expect(readSavedLoops(context)).toEqual({});
    saveLoops(new Map([['40', 'a']]), context);
    saveLoops(new Map([['ore 40', 'b']]), context);
    expect(readSavedLoops(context)).toEqual({ 40: 'a', 'ore 40': 'b' });
  });
});
