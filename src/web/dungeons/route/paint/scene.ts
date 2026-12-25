// Everything that one picture of the map is painted from.
import type { DungeonPoint } from '../../../../schema/dungeon-map.ts';
import type { ScreenPoint } from '../../../maps/gestures.ts';
import type { Lens, ProjectedPoint } from '../camera.ts';
import type { Route, RoutePull } from '../route.ts';
import { type Timeline, findPart, listPullPoints } from '../timeline.ts';

/** Something on the map that says more when the player points at it. */
interface Hit extends ScreenPoint {
  readonly radius: number;
  readonly title: string;
  readonly text: string;
  /** The pull that it belongs to, whose gold and time are shown too. */
  readonly pull: number | null;
  /** The part of the map that a click on it opens. */
  readonly part: number | null;
}

/** What the player sees and points at. */
interface Scene {
  readonly context: CanvasRenderingContext2D;
  readonly lens: Lens;
  readonly route: Route;
  readonly timeline: Timeline;
  /** The part of the map on show, or null for all of them in 3D. */
  readonly part: number | null;
  /** The part that each pack left standing is on, or null when it isn't on any. */
  readonly skippedParts: readonly (number | null)[];
  readonly time: number;
  readonly pointedPull: number | null;
}

/** A pull in the picture. */
interface ScenePull {
  readonly index: number;
  readonly pull: RoutePull;
  /** Its mobs, or its point on the way. */
  readonly spots: readonly ProjectedPoint[];
  readonly isDone: boolean;
  /** Whether it is on, or the player points at it. */
  readonly isLit: boolean;
}

/** Marks stand this many yards over the floor. */
const LIFT = 1;
/** Pixels beyond the edges of the screen that still count as on it. */
const MARGIN = 30;
/** What is closer to the camera than this share of its distance isn't shown. */
const NEAR_SHARE = 0.06;

const FONT = 'system-ui,sans-serif';

const projectMark = ({ lens }: Scene, point: DungeonPoint, lift = LIFT): ProjectedPoint => lens.project({ ...point, height: point.height + lift });

const isInFront = ({ lens: { camera } }: Scene, { depth }: ProjectedPoint): boolean => depth > camera.distance * NEAR_SHARE;

const isOnScreen = (scene: Scene, spot: ProjectedPoint): boolean => {
  const { width, height } = scene.lens.viewport;
  return isInFront(scene, spot) && spot.x > -MARGIN && spot.y > -MARGIN && spot.x < width + MARGIN && spot.y < height + MARGIN;
};

/** Whether a point of the way is on the part of the map on show. */
const isOnPart = ({ part, route: { partStarts } }: Scene, at: number): boolean => part === null || findPart(partStarts, at) === part;

/** How large marks are at this zoom. */
const findScale = ({ lens: { camera, viewport } }: Scene): number => Math.max(0.75, Math.min(2.6, (viewport.height / camera.distance) * 0.9));

/** The pulls on show, with those that stand out last, so that they lie on top. */
const listScenePulls = (scene: Scene): readonly ScenePull[] => {
  const { route, timeline, time, pointedPull } = scene;
  return route.pulls
    .flatMap((pull, index): ScenePull[] => {
      if (!isOnPart(scene, pull.at)) return [];
      const { start = Infinity, end = Infinity } = timeline.fights[index] ?? {};
      const isDone = !route.isFullClear && time >= end;
      const isOn = !route.isFullClear && time > 0 && time >= start && !isDone;
      return [{ index, pull, isDone, isLit: isOn || index === pointedPull, spots: listPullPoints(route, pull).map((point) => projectMark(scene, point)) }];
    })
    .toSorted((first, second) => Number(first.isLit) - Number(second.isLit));
};

/** What a pull is called, such as `Pull 12: Targorr the Dread`. */
const describePull = (index: number, bossName: string | null): string => `Pull ${index + 1}${bossName ? `: ${bossName}` : ''}`;

export { FONT, describePull, findScale, isInFront, isOnPart, isOnScreen, listScenePulls, projectMark };
export type { Hit, Scene, ScenePull };
