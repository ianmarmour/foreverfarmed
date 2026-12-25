// What moves behind the map of a route: the time, the camera, and the pictures.
import type { DungeonFloors, DungeonPoint } from '../../../schema/dungeon-map.ts';
import { findMedian } from '../../../domain/statistics.ts';
import type { ScreenPoint } from '../../maps/gestures.ts';
import { type Store, createStore } from '../../providers/store.ts';
import { ABOVE, type Camera, type Viewport, createLens, fitCamera } from './camera.ts';
import type { DrawFloors } from './floors/floor-view.ts';
import { type Painted, paintScene } from './paint/paint.ts';
import type { Route } from './route.ts';
import { createRoomFinder, findSkippedPart } from './skipped.ts';
import { type Timeline, createTimeline } from './timeline.ts';

/** What shows next to the pointer. */
interface MapTip extends ScreenPoint {
  readonly title: string;
  readonly text: string;
  /** The pull whose gold and time are shown too. */
  readonly pull: number | null;
}

/** A pull that the list should bring into view. It is a new object each time. */
interface ListedPull {
  readonly pull: number;
  readonly isSmooth: boolean;
}

/** What the page shows about the map. */
interface MapStatus {
  /** Seconds since the start of the run. */
  readonly time: number;
  readonly isPlaying: boolean;
  /** The part of the map on show, from 0. */
  readonly part: number;
  readonly view: 'map' | '3d';
  /** What the 3D view waits for. */
  readonly floors: 'unloaded' | 'loading' | 'ready' | 'missing';
  readonly pointedPull: number | null;
  readonly tip: MapTip | null;
  readonly listed: ListedPull | null;
}

/** Where the pictures and the floors of a map come from. */
interface MapFiles {
  /** The picture of the whole dungeon, for the 3D view. */
  readonly picture: string;
  /** The picture of each part. */
  readonly partPictures: readonly string[];
  readonly loadFloors: () => Promise<DungeonFloors>;
}

/** The camera goes along with the group. */
interface Follow {
  /** Whether it still comes closer. */
  readonly isNearing: boolean;
  /** How far it still is from the group, in yards. */
  readonly offset: DungeonPoint;
}

/** The canvases of a map that is on the page. */
interface MapScreen {
  readonly overlay: CanvasRenderingContext2D;
  /** Paints on a canvas that isn't on the page. */
  readonly pen: CanvasRenderingContext2D;
  readonly floorCanvas: HTMLCanvasElement;
}

/** Everything that changes while a map is open. */
interface Engine {
  readonly route: Route;
  readonly files: MapFiles;
  readonly timeline: Timeline;
  readonly store: Store<MapStatus>;
  readonly pictures: Map<number, HTMLImageElement>;
  camera: Camera;
  viewport: Viewport;
  follow: Follow | null;
  screen: MapScreen | null;
  drawFloors: DrawFloors | null;
  skippedParts: readonly (number | null)[];
  painted: Painted;
  /** The next frame that is asked for, or null when nothing changes. */
  nextFrame: number | null;
  /** When the last frame was, in milliseconds. */
  lastFrame: number;
}

const START: MapStatus = { time: 0, isPlaying: false, part: 0, view: 'map', floors: 'unloaded', pointedPull: null, tip: null, listed: null };
const START_CAMERA: Camera = { target: { east: 0, south: 0, height: 0 }, yaw: 0, pitch: ABOVE, distance: 400 };
const NOTHING: Painted = { hits: [], areas: [] };
/** Pixels that stay free when all of the map is shown: at the sides, and under the buttons at the top. */
const SIDE_INSET = 22;
const BOTTOM_INSET = 24;
const TOP_INSET = { alone: 48, beside: 70, below: 104 } as const;
/** On a map narrower than this, the buttons for the parts have a row of their own. */
const NARROW = 560;

const createEngine = (route: Route, files: MapFiles): Engine => ({
  route,
  files,
  timeline: createTimeline(route),
  store: createStore(START),
  pictures: new Map(),
  camera: START_CAMERA,
  viewport: { width: 0, height: 0 },
  follow: null,
  screen: null,
  drawFloors: null,
  skippedParts: route.skipped.map((pack) => findSkippedPart(route, pack)),
  painted: NOTHING,
  nextFrame: null,
  lastFrame: 0,
});

const isFlat = ({ store }: Engine): boolean => store.read().view === 'map';

/** Leaves out the packs in rooms that the picture of a part doesn't show. */
const dropRoomless = (engine: Engine, part: number, picture: HTMLImageElement): void => {
  const { route: { skipped, size } } = engine;
  const showsRoom = createRoomFinder(picture, size);
  engine.skippedParts = engine.skippedParts.map((own, index) => (own === part && !skipped[index]?.dots.some(showsRoom) ? null : own));
};

/** The picture of a part of the map. It paints the map again once it is here. */
const findPicture = (engine: Engine, part: number, repaint: () => void): HTMLImageElement => {
  const known = engine.pictures.get(part);
  if (known) return known;
  const picture = new Image();
  picture.addEventListener('load', () => {
    dropRoomless(engine, part, picture);
    repaint();
  });
  picture.src = engine.files.partPictures[part] ?? engine.files.picture;
  engine.pictures.set(part, picture);
  return picture;
};

/** Paints the map as it is now. */
const paintEngine = (engine: Engine, repaint: () => void): void => {
  const { screen, camera, viewport, route, timeline, skippedParts, store } = engine;
  if (!screen || viewport.width < 2) return;
  const { time, part, pointedPull } = store.read();
  const { overlay, pen, floorCanvas } = screen;
  const isMap = isFlat(engine);
  const lens = createLens(camera, viewport, isMap);
  const density = overlay.canvas.width / viewport.width;
  overlay.setTransform(density, 0, 0, density, 0, 0);
  overlay.clearRect(0, 0, viewport.width, viewport.height);
  floorCanvas.hidden = isMap;
  if (isMap) {
    const picture = findPicture(engine, part, repaint);
    const [corner, end] = [lens.project({ east: 0, south: 0, height: 0 }), lens.project({ east: route.size[0], south: route.size[1], height: 0 })];
    if (picture.naturalWidth > 0) overlay.drawImage(picture, corner.x, corner.y, end.x - corner.x, end.y - corner.y);
  } else engine.drawFloors?.(lens.matrix);
  engine.painted = paintScene({ context: overlay, lens, route, timeline, part: isMap ? part : null, skippedParts, time, pointedPull }, pen);
};

const findTopInset = ({ route: { partStarts }, viewport: { width } }: Engine): number => {
  if (partStarts.length < 2) return TOP_INSET.alone;
  return width < NARROW ? TOP_INSET.below : TOP_INSET.beside;
};

/** Moves the camera to where the whole way on show, with its pulls, fills the map. */
const fitEngine = (engine: Engine): void => {
  const { route: { way, pulls, partStarts }, store, viewport, camera } = engine;
  const isMap = isFlat(engine);
  const { part } = store.read();
  // Its own range of the way, and all of it in 3D.
  const [start, end] = isMap ? [partStarts[part] ?? 0, partStarts[part + 1] ?? Infinity] : [0, Infinity];
  const isShown = (at: number): boolean => at >= start && at < end;
  const points = [...way.filter((_, at) => isShown(at)), ...pulls.filter(({ at }) => isShown(at)).flatMap(({ dots }) => dots.map(({ point }) => point))];
  if (points.length === 0 || viewport.width < 2) return;
  const height = isMap ? 0 : (findMedian(way.map((point) => point.height)) ?? 0);
  engine.camera = fitCamera(camera, viewport, isMap, points, height, { side: SIDE_INSET, top: findTopInset(engine), bottom: BOTTOM_INSET });
};

export { createEngine, fitEngine, isFlat, paintEngine };
export type { Engine, ListedPull, MapFiles, MapScreen, MapStatus, MapTip };
