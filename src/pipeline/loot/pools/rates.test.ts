import { describe, expect, it } from 'vitest';
import { createClassicDrop } from '../../testing/sources.ts';
import { type DropEvidence, estimateDrop, measureSurprise } from './rates.ts';

const createEvidence = (changes: Partial<DropEvidence> = {}): DropEvidence => ({
  itemId: 1,
  classic: null,
  seen: null,
  corpses: 0,
  lootShare: 1,
  isQuestOnly: false,
  isUnrecorded: false,
  usualRate: 0,
  stackSize: 20,
  classicStack: 1,
  ...changes,
});

describe('measureSurprise', () => {
  it('is zero for the drops that a rate leads to, and without corpses', () => {
    expect(measureSurprise(10, 100, 0.1)).toBeCloseTo(0);
    expect(measureSurprise(0, 0, 0.5)).toBe(0);
  });

  it('grows with the number of corpses', () => {
    expect(measureSurprise(230, 1890, 0.0016)).toBeCloseTo(10 * measureSurprise(23, 189, 0.0016));
  });
});

describe('estimateDrop', () => {
  it('uses the 1.12 table when nobody recorded the mob', () => {
    expect(estimateDrop(createEvidence({ classic: createClassicDrop(0.25, { count: 0.5 }) }))).toMatchObject({ chance: 25, units: 0.5, isMeasured: false, isRateUnknown: false });
  });

  it('has no rate for an item that a source only names', () => {
    expect(estimateDrop(createEvidence())).toMatchObject({ chance: 0, units: 0, isRateUnknown: true });
  });

  it('pulls a few corpses toward the 1.12 rate', () => {
    // 5 of 10 corpses had it, and the 1.12 rate of 20% weighs as much as 15 corpses.
    const drop = estimateDrop(createEvidence({ classic: createClassicDrop(0.2), seen: { drops: 5, units: 10 }, corpses: 10 }));
    expect(drop).toMatchObject({ chance: 32, units: 0.64, isMeasured: true, isRough: false });
  });

  it('lets a rare drop stay at its 1.12 rate when a few hundred corpses had none', () => {
    const drop = estimateDrop(createEvidence({ classic: createClassicDrop(0.0001), corpses: 300 }));
    expect(drop.chance).toBeCloseTo(0.0099, 4);
    expect(drop.isUnseen).toBe(false);
  });

  it('marks a common 1.12 drop that nobody has seen', () => {
    expect(estimateDrop(createEvidence({ classic: createClassicDrop(0.5), corpses: 6 })).isUnseen).toBe(true);
  });

  it('gives little weight to a 1.12 rate that players rule out', () => {
    expect(estimateDrop(createEvidence({ classic: createClassicDrop(0.0016), seen: { drops: 230, units: 230 }, corpses: 1890 })).chance).toBeCloseTo(12.1);
  });

  it('pulls a new drop toward its usual rate', () => {
    // The usual rate of 1% weighs as much as 100 corpses.
    const drop = estimateDrop(createEvidence({ seen: { drops: 1, units: 1 }, corpses: 5, usualRate: 0.01 }));
    expect(drop).toMatchObject({ chance: 1.9, isRough: true, isMeasured: false });
  });

});

describe('the special cases of a drop', () => {
  it('counts the kills that leave no corpse', () => {
    expect(estimateDrop(createEvidence({ seen: { drops: 95, units: 95 }, corpses: 100, usualRate: 0, lootShare: 0.8 })).chance).toBeCloseTo(72.4);
  });

  it('keeps the 1.12 rate of a quest drop until someone sees it', () => {
    const quest = createEvidence({ classic: createClassicDrop(0.4), corpses: 100, isQuestOnly: true });
    expect(estimateDrop(quest)).toMatchObject({ chance: 40, isQuestOnly: true, isMeasured: false });
    expect(estimateDrop({ ...quest, seen: { drops: 40, units: 40 } }).isQuestOnly).toBe(false);
  });

  it('keeps the 1.12 rate of an item that recorders leave out', () => {
    expect(estimateDrop(createEvidence({ classic: createClassicDrop(0.4), corpses: 100, isUnrecorded: true }))).toMatchObject({ chance: 40, isMeasured: false });
  });

  it('never gives more than a stack', () => {
    expect(estimateDrop(createEvidence({ classic: createClassicDrop(0.5, { count: 5 }), stackSize: 5 })).units).toBe(2.5);
    expect(estimateDrop(createEvidence({ seen: { drops: 1, units: 9 }, corpses: 1000, stackSize: 5 })).units).toBeCloseTo(0.005);
  });
});
