// Paints one picture of the map.
import { findGroup } from '../timeline.ts';
import { paintSkipped } from './dots.ts';
import { paintLabels } from './labels.ts';
import { paintGroup, paintPartLinks, paintStops } from './marks.ts';
import { type PullArea, createAreas, paintPulls } from './pulls.ts';
import { type Hit, type Scene, listScenePulls } from './scene.ts';
import { paintWay } from './way.ts';

/** What is in a picture of the map, to find what the player points at. */
interface Painted {
  /** The marks, the topmost last. */
  readonly hits: readonly Hit[];
  readonly areas: readonly PullArea[];
}

/** Paints everything that lies on the map. `pen` belongs to a second canvas of the same size. */
const paintScene = (scene: Scene, pen: CanvasRenderingContext2D): Painted => {
  const { context, route: { isFullClear }, timeline, time } = scene;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  const skipped = paintSkipped(scene);
  const pulls = listScenePulls(scene);
  const areas = createAreas(scene, pulls);
  const group = isFullClear ? null : findGroup(timeline, time);
  if (group) paintWay(scene, pen, areas, group.passed);
  const hits = [...skipped, ...paintPulls(scene, pulls, areas), ...paintStops(scene), ...paintLabels(scene, pulls)];
  if (!group) return { hits, areas };
  const links = paintPartLinks(scene);
  paintGroup(scene, group);
  return { hits: [...hits, ...links], areas };
};

export { paintScene };
export type { Painted };
