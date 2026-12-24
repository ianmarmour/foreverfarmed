import { describe, expect, it } from 'vitest';
import { createArea, createSite, createType } from './samples.ts';
import { joinSharedSpots } from './shared-spots.ts';

const RARE = -4401;
const COMMON = 13;
const area = createArea();
const types = new Map([[RARE, createType({ name: 'Demonsage' })], [COMMON, createType()], [99, createType({ profession: 'mining' })]]);
const shareUp = new Map([[RARE, 0.5], [COMMON, 0.5]]);

/** Sites in a row, 20 yards apart. */
const createRow = (count: number, nodeId: number, top: number) => Array.from({ length: count }, (_, index) => createSite(index * 2, top, [nodeId]));

describe('joinSharedSpots', () => {
  it('joins two nodes that are in the same places', () => {
    const sites = [...createRow(30, RARE, 10), ...createRow(40, COMMON, 10.5), createSite(50, 90, [99])];
    const joined = joinSharedSpots(area, { sites, shareUp }, types);
    expect(joined.sites).toHaveLength(41);
    expect(joined.sites[0]).toEqual(createSite(0, 10, [RARE, COMMON]));
    expect(joined.sites[35]).toEqual(createSite(70, 10.5, [COMMON, RARE]));
    const [rare = 0, common = 0] = [joined.shareUp.get(RARE), joined.shareUp.get(COMMON)];
    expect(rare + common).toBeCloseTo(1, 2);
    expect(rare).toBeLessThan(common);
  });

  it.each([
    ['are apart', [...createRow(30, RARE, 10), ...createRow(30, COMMON, 20)]],
    ['have too few sites', [...createRow(24, RARE, 10), ...createRow(30, COMMON, 10)]],
    ['belong to two professions', [...createRow(30, 99, 10), ...createRow(30, COMMON, 10)]],
  ])('leaves nodes alone that %s', (_, sites) => {
    const zone = { sites, shareUp: new Map([...shareUp, [99, 0.5]]) };
    expect(joinSharedSpots(area, zone, types)).toEqual(zone);
  });
});
