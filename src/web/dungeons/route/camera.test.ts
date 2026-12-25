import { describe, expect, it } from 'vitest';
import { createPoint } from '../../../../tst/samples.ts';
import { ABOVE, type Camera, createLens, fitCamera, panCamera, turnCamera, zoomCamera } from './camera.ts';

const viewport = { width: 800, height: 600 };
const camera: Camera = { target: createPoint(50, 50), yaw: 0, pitch: ABOVE, distance: 200 };
const tilted: Camera = { ...camera, yaw: 0.35, pitch: 0.95 };

describe('a lens', () => {
  it('shows the target in the middle, and north at the top', () => {
    const { project } = createLens(camera, viewport, true);
    const north = project(createPoint(50, 40));

    expect(project(camera.target)).toMatchObject({ x: 400, y: 300 });
    expect(north.x).toBeCloseTo(400);
    expect(north.y).toBeLessThan(300);
    expect(project(createPoint(60, 50)).x).toBeGreaterThan(400);
  });

  it('ignores heights on a flat map', () => {
    const { project } = createLens(camera, viewport, true);

    expect(project(createPoint(10, 20, 30))).toEqual(project(createPoint(10, 20)));
  });

  it('gives the graphics card the same picture', () => {
    const { matrix, project } = createLens(tilted, viewport, false);
    const point = [70, 20, 12, 1];
    const [x = 0, y = 0, , depth = 1] = [0, 1, 2, 3].map((row) => point.reduce((sum, value, column) => sum + value * (matrix[column * 4 + row] ?? 0), 0));
    const projected = project(createPoint(70, 20, 12));

    expect((x / depth + 1) * 400).toBeCloseTo(projected.x, 1);
    expect((1 - y / depth) * 300).toBeCloseTo(projected.y, 1);
    expect(depth).toBeCloseTo(projected.depth, 3);
  });
});

describe('a camera', () => {
  it('moves the map along with the pointer', () => {
    const { x, y } = createLens(panCamera(camera, viewport, 30, -20), viewport, true).project(camera.target);

    expect(x).toBeCloseTo(430);
    expect(y).toBeCloseTo(280, 1);
  });

  it('stays within its limits', () => {
    expect([0.001, 1000].map((factor) => zoomCamera(camera, factor).distance)).toEqual([35, 1600]);
    expect([-9, 9].map((pitch) => turnCamera(camera, 1, pitch))).toMatchObject([{ yaw: 1, pitch: 0.2 }, { yaw: 1, pitch: ABOVE }]);
  });

  it.each([[true, camera], [false, tilted]])('fits all points between the insets (flat: %s)', (isFlat, start) => {
    const points = [createPoint(0, 0, 5), createPoint(300, 40), createPoint(120, 90, -8)];
    const fitted = fitCamera(start, viewport, isFlat, points, 0, { side: 20, top: 70, bottom: 30 });
    const spots = points.map(createLens(fitted, viewport, isFlat).project);

    expect(Math.min(...spots.map(({ x }) => x))).toBeCloseTo(20, 0);
    expect(Math.max(...spots.map(({ x }) => x))).toBeCloseTo(780, 0);
    expect(Math.min(...spots.map(({ y }) => y))).toBeGreaterThan(69);
    expect(Math.max(...spots.map(({ y }) => y))).toBeLessThan(571);
  });
});
