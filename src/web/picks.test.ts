import { describe, expect, it } from 'vitest';
import { found, hourOf, type Patch } from './picks.ts';

const HOUR = 3600;

describe('found', () => {
  it('finds a node that never comes back once', () => {
    expect(found(1, HOUR * 10, 300, 0)).toBeCloseTo(1);
  });

  it('finds nothing when none of the pool is on the loop', () => {
    expect(found(0, 300, 300, 0)).toBe(0);
  });

  it('finds fewer nodes when only part of the pool is on the loop', () => {
    const whole = found(1, 600, 300, 0);
    const half = found(0.5, 600, 300, 0);

    expect(half).toBeLessThan(whole / 2);
    expect(half).toBeGreaterThan(0.5);
  });

  it('starts over with every node up on each layer', () => {
    expect(found(1, HOUR * 10, 60, 3)).toBeCloseTo(4);
  });
});

describe('hourOf', () => {
  const patch: Patch = { up: 5, on: 0.8, respawn: 600, secs: 10 };

  it('keeps the riding time when there is nothing to pick', () => {
    expect(hourOf(300, [], 0)).toEqual({ lap: 300, nodes: [] });
  });

  it('makes a lap longer than its ride by the stops', () => {
    const { lap, nodes } = hourOf(300, [patch], 0);
    const picksPerLap = ((nodes[0] ?? 0) * lap) / HOUR;

    expect(lap).toBeCloseTo(300 + picksPerLap * patch.secs, 0);
  });

  it('never picks more in a lap than the pool keeps up on the loop', () => {
    const { lap, nodes } = hourOf(300, [patch], 0);

    expect(((nodes[0] ?? 0) * lap) / HOUR).toBeLessThanOrEqual(patch.up * patch.on + 0.01);
  });
});
