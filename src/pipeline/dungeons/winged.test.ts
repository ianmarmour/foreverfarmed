import { describe, expect, it } from 'vitest';
import { WINGED_DUNGEONS, fileMobs } from './winged.ts';

const wings = WINGED_DUNGEONS.get('Stratholme')?.wings ?? [];

describe('fileMobs', () => {
  it('files a creature under the wing that names it most often', () => {
    const text = 'n(5, {}) n(MAIN_GATE, { n(1, {}), crs = { 2, 3 }, cr = 4 }) n(SERVICE_ENTRANCE, { creatureID = 2, crs = { 2 }, n(4, {}) })';
    expect(fileMobs(text, wings)).toEqual(new Map([[1, 'Stratholme Live'], [2, 'Stratholme Undead'], [3, 'Stratholme Live'], [4, 'Stratholme Live']]));
  });

  it('gives null when the file has only one of the wings', () => {
    expect(fileMobs('n(MAIN_GATE, { n(1, {}) })', wings)).toBeNull();
  });
});
