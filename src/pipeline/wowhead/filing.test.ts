import { describe, expect, it } from 'vitest';
import type { WowheadRecord } from '../sources/wowhead.ts';
import { filePages } from './filing.ts';
import { type WowheadPage, readPages } from './page.ts';

type PageContents = WowheadPage['wowhead'];

const createPage = (changes: Partial<PageContents> = {}, kind: WowheadPage['kind'] = 'npc'): WowheadPage => ({
  kind,
  id: 7,
  wowhead: { fetchedAt: '2026-12-24T04:28:51Z', name: 'Herod', facts: ['Worth:5 82'], maps: [], tables: [], ...changes },
});

const createRow = (id: number, drops: number | null, outOf: number | null, stack?: string): PageContents['tables'][number]['rows'][number] => ({ id, drops, outOf, ...(stack ? { stack } : {}) });

const fileOne = (page: WowheadPage): WowheadRecord | undefined => filePages({}, [page], () => {})[`${page.kind}:7`];

describe('readPages', () => {
  it('reads reports one after another and in a list', () => {
    const page = createPage();
    const text = JSON.stringify(page, null, 2);
    expect(readPages(`${text}\n${text}\n`)).toEqual([page, page]);
    expect(readPages(`[${text}, ${text}]`)).toEqual([page, page]);
  });

  it('fails for a file that is no report', () => {
    expect(() => readPages('{"kind":"npc"}')).toThrow('Invalid input');
  });
});

describe('filePages', () => {
  it('reads the facts of a mob', () => {
    const facts = ['Level: 55 - 57', 'Classification: Rare Elite', 'Worth:1 8 58'];
    expect(fileOne(createPage({ facts }))).toMatchObject({ name: 'Herod', day: '2026-12-24', rank: 2, levels: [55, 57], coin: 10_858 });
  });

  it('has no levels when the page has none, and the rank of a normal mob', () => {
    expect(fileOne(createPage())).toMatchObject({ rank: 0, levels: null, coin: 582 });
  });

  it('counts every drop of the largest number of corpses', () => {
    const rows = [createRow(1, 50, 1000), createRow(2, 30, 500, '1-3'), createRow(3, 10, 1000, '1-1'), createRow(4, null, null)];
    const loot = fileOne(createPage({ tables: [{ kind: 'drops', rows }] }))?.loot;
    expect(loot).toEqual({
      total: 1000,
      drops: new Map([[1, { seen: 50, average: null, most: 1 }], [2, { seen: 60, average: 2, most: 3 }], [3, { seen: 10, average: null, most: 1 }]]),
    });
  });

  it('reads what a crate holds and what a corpse is skinned for', () => {
    const tables = ['contents', 'skinning'].map((kind) => ({ kind, rows: [createRow(1, 1, 2)] }));
    const record = fileOne(createPage({ facts: [], tables }, 'item'));
    expect(record).toMatchObject({ rank: null, loot: { total: 2 }, skins: { total: 2 } });
  });

  it('keeps the places of an object, and those of a mob on the map of a dungeon that needs them', () => {
    const maps = [{ name: 'Wetlands', coords: [[45.8, 60.3]] }, { name: 'City of Dalaran', coords: [[1, 2]] }] satisfies PageContents['maps'];
    expect([...(fileOne(createPage({ maps }, 'object'))?.pins.keys() ?? [])]).toEqual(['Wetlands', 'City of Dalaran']);
    expect(fileOne(createPage({ maps }))?.pins).toEqual(new Map([['City of Dalaran', [{ x: 1, y: 2 }]]]));
  });

  it('replaces the last record of a page, and leaves out a page with nothing recorded', () => {
    const messages: string[] = [];
    const onFile = filePages({}, [createPage(), createPage({}, 'object')], () => {});
    const filed = filePages(onFile, [createPage({ facts: ['Worth:1'] }), createPage({ facts: [] }, 'item')], (message) => messages.push(message));
    expect(Object.keys(filed)).toEqual(['npc:7', 'object:7']);
    expect(filed['npc:7']?.coin).toBe(1);
    expect(messages).toEqual(['item 7 Herod has nothing recorded']);
  });
});
