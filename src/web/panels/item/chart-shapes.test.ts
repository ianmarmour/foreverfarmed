import { describe, expect, it } from 'vitest';
import { drawChart } from './chart-shapes.ts';

describe('drawChart', () => {
  it('draws a line over the area and the bars', () => {
    const { line, area, dots, bars, levels } = drawChart({ prices: [100, 200, 300], listed: [0, 5, 10] });

    expect(line).toBe('M64 149.9L327 88.3L590 26.8');
    expect(area).toBe('M64 149.9L327 88.3L590 26.8L590 164.64L64 164.64Z');
    expect(dots).toHaveLength(3);
    expect(levels.map(({ price }) => price)).toEqual([300, 200, 100]);
    expect(bars).toEqual([{ x: 321, y: 200.7, width: 12, height: 23.3 }, { x: 584, y: 177.4, width: 12, height: 46.6 }]);
  });

  it('leaves out hours without a price, and still has a place to hover for each', () => {
    const { line, hours } = drawChart({ prices: [100, null, 300, 200], listed: [1, 1, 1, 1] });

    expect(line.match(/[ML]/g)).toHaveLength(3);
    expect(hours.map(({ width }) => width).reduce((total, width) => total + width)).toBeCloseTo(526, 0);
  });

  it('shows a single price as a dot in the middle', () => {
    const { line, area, dots } = drawChart({ prices: [100], listed: [3] });

    expect(line).toBe('M327 88.3');
    expect(area).toBeNull();
    expect(dots).toEqual([{ x: 327, y: 88.3 }]);
  });
});
