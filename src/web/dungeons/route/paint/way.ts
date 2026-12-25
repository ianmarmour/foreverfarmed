import type { TrackPoint } from '../timeline.ts';
import type { PullArea } from './pulls.ts';
import { type Scene, isInFront, projectMark } from './scene.ts';

/** How a line looks. */
interface LineLook {
  readonly color: string;
  readonly width: number;
}

const SHADE: LineLook = { color: '#000a', width: 6 };
const LINE: LineLook = { color: '#f2c14e', width: 2.8 };
const WALKED: LineLook = { color: '#0d1013a0', width: 3.2 };

/** The line along a part of the track. It breaks where the way is on another part of the map, or behind the camera. */
const createLine = (scene: Scene, track: readonly TrackPoint[]): Path2D => {
  const path = new Path2D();
  let isBroken = true;
  for (const { point, part } of track) {
    const spot = projectMark(scene, point);
    const isShown = isInFront(scene, spot) && (scene.part === null || part === scene.part);
    if (isShown && isBroken) path.moveTo(spot.x, spot.y);
    else if (isShown) path.lineTo(spot.x, spot.y);
    isBroken = !isShown;
  }
  return path;
};

const strokeLine = (pen: CanvasRenderingContext2D, path: Path2D, { color, width }: LineLook): void => {
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.stroke(path);
};

/**
 * Paints the way with a second canvas. It runs between the pulls, not beneath them, so their areas are cut out of it.
 * `passed` is the last point of the track that the group has passed.
 */
const paintWay = (scene: Scene, pen: CanvasRenderingContext2D, areas: readonly PullArea[], passed: number): void => {
  const { context, timeline: { track } } = scene;
  pen.save();
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.clearRect(0, 0, pen.canvas.width, pen.canvas.height);
  pen.setTransform(context.getTransform());
  pen.lineJoin = 'round';
  pen.lineCap = 'round';
  const whole = createLine(scene, track);
  strokeLine(pen, whole, SHADE);
  strokeLine(pen, whole, LINE);
  if (passed > 0) strokeLine(pen, createLine(scene, track.slice(0, passed + 1)), WALKED);
  pen.globalCompositeOperation = 'destination-out';
  pen.fillStyle = '#000';
  for (const { path } of areas) pen.fill(path);
  pen.restore();
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.drawImage(pen.canvas, 0, 0);
  context.restore();
};

export { paintWay };
