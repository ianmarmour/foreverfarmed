import { createPullColor } from '../colors.ts';
import { createArea } from '../shapes.ts';
import { DARK, MOB_COLOR, paintDots } from './dots.ts';
import { type Hit, type Scene, type ScenePull, describePull, findScale, isInFront } from './scene.ts';

/** The area of a pull on the screen. */
interface PullArea {
  readonly pull: number;
  readonly path: Path2D;
}

/** How far the area of a pull reaches beyond its mobs, in pixels. */
const findReach = (scene: Scene): number => 5 + 4.5 * findScale(scene);

/** The areas around the mobs of each pull. A full clear has none. */
const createAreas = (scene: Scene, pulls: readonly ScenePull[]): readonly PullArea[] => {
  if (scene.route.isFullClear) return [];
  return pulls
    .filter(({ spots }) => spots.every((spot) => isInFront(scene, spot)))
    .map(({ index, spots }) => ({ pull: index, path: createArea(spots, findReach(scene)) }));
};

const paintArea = (context: CanvasRenderingContext2D, { index, isDone, isLit }: ScenePull, path: Path2D): void => {
  context.globalAlpha = isDone ? 0.3 : 1;
  context.lineWidth = isLit ? 7 : 5;
  context.strokeStyle = `${DARK}b0`;
  context.stroke(path);
  context.fillStyle = createPullColor(index, 58, isLit ? 0.6 : 0.38);
  context.fill(path);
  context.lineWidth = isLit ? 4 : 2.6;
  context.strokeStyle = createPullColor(index, isLit ? 78 : undefined);
  context.stroke(path);
  context.globalAlpha = 1;
};

/** Paints each pull's area in its color, and then all of the mobs. */
const paintPulls = (scene: Scene, pulls: readonly ScenePull[], areas: readonly PullArea[]): readonly Hit[] => {
  const paths = new Map(areas.map(({ pull, path }) => [pull, path]));
  for (const pull of pulls) {
    const path = paths.get(pull.index);
    if (path) paintArea(scene.context, pull, path);
  }
  return pulls.flatMap(({ index, pull: { dots, bossName, text }, isDone }) => paintDots(scene, dots, scene.route.isFullClear
    ? { title: null, text: '', pull: null, color: MOB_COLOR, alpha: 1 }
    : { title: describePull(index, bossName), text, pull: index, color: createPullColor(index, 74), alpha: isDone ? 0.35 : 1 }));
};

export { createAreas, findReach, paintPulls };
export type { PullArea };
